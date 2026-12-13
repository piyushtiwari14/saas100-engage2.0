# Architecture

## System context

```
 Browser (Next.js UI + SSE) ──────────┐
 Meta WhatsApp / Resend / Google / ───┤ webhooks, OAuth
 Stripe                               │
                                      ▼
                         ┌──────────────────────┐        ┌────────────────────┐
                         │ apps/web (Next.js 16)│        │ apps/worker (BullMQ)│
                         │ UI, REST, webhooks,  │        │ broadcasts, SLA,    │
                         │ SSE, auth            │        │ GBP sync, workflows,│
                         └───────┬──────────────┘        │ Stripe usage sync   │
                                 │                       └─────────┬───────────┘
              ┌──────────────────┼───────────────┬─────────────────┘
              ▼                  ▼               ▼
        PostgreSQL 16        Redis 7        S3-compatible
        + pgvector       (queues, pub/sub)    object storage
```

Two deployable processes, one shared set of packages. Both are stateless.

## Monorepo (pnpm + Turborepo)

| Path | Purpose |
|---|---|
| `apps/web` | Next.js 16 App Router: pages, `/api/*` routes, webhooks, SSE, auth/RBAC |
| `apps/worker` | BullMQ workers and repeatable schedules |
| `packages/db` | Drizzle schema + SQL migrations, secrets vault, quota engine, contact resolution, tenant scope helper, PGlite test harness, seed |
| `packages/channels` | Redis client, realtime pub/sub, S3 presign, WhatsApp / email / GBP adapters, inbound ingest, outbound send, queues, quota notifications |
| `packages/ai` | LLM gateway (OpenAI / Anthropic / Gemini, BYOK-aware), pgvector RAG, workflow engine, MCP and webhook tools |
| `packages/ui` | Small shared component set (Button, Input, Card, Badge, ...) |

Dependency direction: `web`, `worker` → `ai`, `channels` → `db`. `ui` is used by `web` only. Route files in `apps/web` hold only HTTP handlers; helpers live in `apps/web/src/lib`.

## Key flows

### Inbound message (WhatsApp / email / live chat)
1. Webhook route verifies the provider signature or token, resolves the workspace from the URL, loads the workspace secret.
2. `ingestInboundMessage` (channels): dedupe on `providerMessageId`, `resolveOrCreateContact` (ON CONFLICT DO NOTHING + re-select), take a per-contact+channel advisory lock, reuse or create the open conversation, insert the message (unique index on `workspace_id, external_id` is the final guard).
3. Publish `message.created` to Redis channel `ws:{workspaceId}:events`.
4. `/api/events` streams it to the browser over SSE.

### Outbound message
`sendOutboundMessage` chooses the adapter from the conversation's channel, checks the WhatsApp quota inside a transaction (`withQuota`), sends, stores the message.

### Quota check
`assertQuotaAvailable(orgId, resource, amount, tx)` locks the subscription row `FOR UPDATE`, evaluates the policy (`evaluateQuotaPolicy`), and the caller inserts inside the same transaction, so concurrent callers serialize. Hard resources throw; metered ones record overage.

### Durable AI workflow
1. `POST /api/ai/runs` inserts a run and enqueues a BullMQ job.
2. The worker calls `advanceWorkflowRun`, which executes nodes and persists state and a step row per node.
3. Pausing nodes (`wait`, `human_approval`, `await_reply`) set status `waiting` with a resume token.
4. Resume (`/api/ai/runs/[id]/resume`, a reply, or a timer) enqueues a job whose id is derived from the token. The engine consumes the token once under a row lock, so duplicate or concurrent resumes execute the next node once.

### Billing
Stripe Checkout creates the subscription; `/api/webhooks/stripe` verifies the signature, maps status (`mapStripeStatusToSubscription`) and plan (`planFromPriceId`) and updates limits. An hourly worker job sends metered overage deltas (tracked in `subscriptions.reported_overage`) to Stripe meter events.

## Real-time
SSE, not WebSockets: one-way, works through proxies, reconnects automatically. Each connection subscribes to one Redis channel for its workspace.

## Background jobs

| Queue | Schedule | Job |
|---|---|---|
| `broadcast` | on demand | Send a batch of a broadcast, update per-recipient status |
| `sla` | every 1 min | Mark first-response / resolution breaches |
| `gmb` | every 15 min | Fan out one sync job per workspace with locations |
| `workflow` | on demand | Advance a workflow run |
| `billing` | every 1 hour | Report metered overage to Stripe |

## Design decisions

| Decision | Reason |
|---|---|
| Drizzle + SQL migrations | Typed queries, plain SQL migrations reviewable in PRs, works with pgvector |
| One database, `workspace_id` on every tenant row | Simple ops; isolation enforced in code, backed by RLS policies |
| Postgres as the workflow store | Durability and row locks without a second system |
| Per-knowledge-base embedding provider | Vectors from different models are not comparable, so the choice is fixed at creation |
| Secrets in a vault table, not env | Per-workspace credentials, rotatable, encrypted with a platform key |
| PGlite for DB tests | Real Postgres semantics and real migrations with no Docker in CI |

## Known limits
- Isolation is app-level plus permissive RLS until a non-owner DB role is configured.
- PGlite tests are single-connection; cross-connection races are covered by the Docker smoke test instead.
- Live third-party integrations are covered by unit tests with mocks, not by automated live tests.
