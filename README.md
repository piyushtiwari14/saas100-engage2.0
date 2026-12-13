# Saas100 Engage 2.0

Unified multi-tenant platform: omnichannel inbox (email, live chat, WhatsApp), WhatsApp CRM + broadcasts,
Google Business Profile reputation management, and AI agents / RAG / durable workflows. Agency → client-workspace
tenancy with Stripe plans and BYOK.

## Layout
- `apps/web` — Next.js 16 UI, REST/webhook APIs, SSE (`/api/events`)
- `apps/worker` — BullMQ jobs: broadcasts, SLA scan, GMB sync, durable workflow runner
- `packages/db` — Drizzle schema + migrations, secrets vault, quota engine, contact resolution
- `packages/channels` — Redis pub/sub, S3 presign, WhatsApp/email/GMB adapters, ingest, queues
- `packages/ai` — LLM gateway (BYOK-aware), pgvector RAG, workflow engine, MCP/webhook tools
- `packages/ui` — small shared component set

## Run locally
```powershell
cp .env.example .env            # set AUTH_SECRET and ENCRYPTION_KEY (64 hex chars)
docker compose up -d            # postgres(pgvector), redis, S3-compatible mock (bucket auto-created)
pnpm install
pnpm --filter @engage/db db:migrate
pnpm --filter @engage/db db:seed      # optional demo data
pnpm --filter @engage/web dev   # http://localhost:3000
pnpm --filter @engage/worker dev
```
Everything in containers: `docker compose --profile app up --build`.

## Checks
`pnpm test; pnpm typecheck; pnpm build`

## Setup per workspace (Billing & BYOK page)
- WhatsApp: save `meta_whatsapp` keys (`access_token`, `phone_number_id`, `app_secret`, `verify_token`), point Meta's webhook at `/api/webhooks/whatsapp/<workspaceId>`.
- Email: save `inbound_email/webhook_token` + `resend` keys; point your inbound provider at `/api/webhooks/email/<workspaceId>?token=…`.
- Live chat: `<script src="…/widget.js" data-workspace="<workspaceId>"></script>`.
- GBP: save `google/refresh_token`; set `GOOGLE_CLIENT_ID/SECRET`.
- Stripe: webhook → `/api/webhooks/stripe`; set `STRIPE_PRICE_*`.

## Notes
- Tenant isolation: every query filters by `workspace_id`. Migration `0002` also adds Postgres RLS policies keyed on `app.workspace_id` (set by `withWorkspaceScope`). They are inert while the setting is unset; to enforce them, connect as a non-owner role and `FORCE ROW LEVEL SECURITY`.
- LLM providers: OpenAI, Anthropic, Gemini (by model prefix `claude*`, `gemini*`, else OpenAI). Each knowledge base picks OpenAI or Gemini embeddings (1536-dim) at creation.
- Stripe: set `STRIPE_METER_*` to the meter event names; the worker reports metered overage hourly.
- DB tests run on in-process PGlite with the real migrations, so no Docker is needed for `pnpm test`.
