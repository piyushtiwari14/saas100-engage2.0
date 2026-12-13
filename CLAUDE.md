# CLAUDE.md

Guidance for AI coding assistants and new contributors working in this repository. Read this first, then the doc linked for the area you touch.

## What this is
Saas100 Engage 2.0: multi-tenant SaaS combining an omnichannel inbox, WhatsApp CRM and broadcasts, Google Business Profile management, and AI agents/RAG/workflows. Overview in [PRODUCT.md](PRODUCT.md), design in [ARCHITECTURE.md](ARCHITECTURE.md).

## Commands

```powershell
pnpm install
docker compose up -d                       # postgres, redis, s3 mock
pnpm --filter @engage/db db:migrate
pnpm --filter @engage/db db:seed           # optional demo data
pnpm --filter @engage/web dev              # http://localhost:3000
pnpm --filter @engage/worker dev
pnpm typecheck; pnpm test; pnpm build      # run all three before committing
pnpm --filter @engage/db db:generate       # after changing packages/db/src/schema
node prisma/generate.mjs                   # refresh the Prisma reference schema
```

## Layout
`apps/web` (Next.js 16, API + UI), `apps/worker` (BullMQ), `packages/db`, `packages/channels`, `packages/ai`, `packages/ui`. Dependency direction: apps -> ai/channels -> db.

## Non-negotiable rules
1. **Tenant scope**: every tenant query, Redis channel, cache key and job payload includes `workspace_id`. Take it from the verified session context, never from the request body.
2. **Secrets**: encrypted (AES-256-GCM) in `workspace_secrets`, never returned to the browser, never logged.
3. **Quota**: use `assertQuotaAvailable` / `withQuota`. BYOK usage is recorded with `fundingSource='byok'` and does not count against platform credits.
4. **Idempotency**: webhooks, queue jobs and resume tokens must be safe to run twice.
5. **Migrations**: edit schema, run `db:generate`, commit the SQL. Never edit an applied migration.
6. **Next.js route files** export only HTTP handlers; put helpers in `apps/web/src/lib`.
7. **Next.js 16**: `params`, `cookies()` and `headers()` are async.
8. Do not modify the read-only reference folders `libredesk/`, `OpenGMB/`, `wacrm/`, `coze-studio/`.
9. Keep changes minimal: reuse existing helpers, avoid new dependencies and speculative abstractions.

## Where things live

| Need | Look in |
|---|---|
| Auth, RBAC, workspace context | `apps/web/src/lib/auth/` |
| HTTP helpers, client fetch | `apps/web/src/lib/http.ts`, `client.ts` |
| Plans and Stripe logic | `apps/web/src/lib/stripe.ts` |
| Schema | `packages/db/src/schema/*.ts` |
| Quota engine | `packages/db/src/billing/quota.ts` |
| Contact resolution | `packages/db/src/crm/contacts.ts` |
| Inbound/outbound messages | `packages/channels/src/ingest.ts`, `outbound.ts` |
| LLM routing, RAG, workflow engine | `packages/ai/src/` |
| Worker jobs | `apps/worker/src/jobs/` |
| DB test harness | `packages/db/src/testing/` |

## Testing notes
- DB tests use PGlite with the real migrations (`createTestDb`, `seedTenant` from `@engage/db/testing`); no Docker needed.
- Race conditions across connections are only proven against real Postgres; use `docker compose up -d` and drive the running app.
- When adding a dependency that uses `drizzle-orm`, also add `@electric-sql/pglite@0.3.14` as a devDependency to avoid duplicate drizzle peer variants.

## Local ports
Postgres 5433, Redis 6380, S3 mock 9090, web 3000 (remapped to avoid clashes with services already on the host).

## Conventions
See [CODING_STANDARDS.md](CODING_STANDARDS.md), [API_GUIDELINES.md](API_GUIDELINES.md), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [SECURITY.md](SECURITY.md). Commits use Conventional Commits.
