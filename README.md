# Saas100 Engage 2.0

**One workspace for customer conversations, WhatsApp marketing, Google reputation and AI automation, built for agencies that run many client businesses.**

[![CI](https://github.com/piyushtiwari14/saas100-engage2.0/actions/workflows/ci.yml/badge.svg)](https://github.com/piyushtiwari14/saas100-engage2.0/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%E2%89%A522-339933) ![Next.js](https://img.shields.io/badge/Next.js-16-black) ![Postgres](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-336791)

## What you get

| | |
|---|---|
| **Shared inbox** | Email, website live chat and WhatsApp in one place. Macros, SLA timers, CSAT, live updates, public Help Center. |
| **WhatsApp CRM** | Contacts, CSV import, merge, deal pipelines, templates and rate-limited broadcasts. |
| **Google Business Profile** | Connect Google, import locations, reply to reviews, schedule posts, track rankings, client approvals. |
| **AI agents and workflows** | OpenAI, Anthropic and Gemini. pgvector knowledge bases. Visual workflow builder with durable runs and human approval steps. |
| **Agency tenancy** | Organization -> client workspaces, role-based access, seat and workspace limits. |
| **Plans and BYOK** | Stripe plans, quotas with 80% / 95% warnings, metered overage, bring-your-own AI keys (encrypted). |

## Architecture at a glance

```
Browser ─► apps/web (Next.js 16: UI, REST, webhooks, SSE) ─┐
Webhooks (Meta, Resend, Stripe, Google) ─►                  ├─► PostgreSQL 16 + pgvector
                          apps/worker (BullMQ jobs) ────────┤   Redis (queues, pub/sub)
                                                            └─► S3-compatible storage
```

```
apps/web         Next.js app, API routes, webhooks, SSE
apps/worker      Broadcasts, SLA scan, GBP sync, workflow runner, Stripe usage sync
packages/db      Drizzle schema + migrations, secrets vault, quota engine, contact resolution
packages/channels  WhatsApp / email / GBP adapters, ingest, outbound, queues, realtime
packages/ai      LLM gateway, RAG, workflow engine, MCP tools
packages/ui      Shared components
prisma/          Generated Prisma reference schema (read-only; Drizzle owns the DB)
```

Details: [ARCHITECTURE.md](ARCHITECTURE.md) · [DATABASE.md](DATABASE.md)

## Quick start

Prerequisites: Node 22+, pnpm 9, Docker.

```powershell
git clone https://github.com/piyushtiwari14/saas100-engage2.0.git
cd saas100-engage2.0
cp .env.example .env          # set AUTH_SECRET (32+ chars) and ENCRYPTION_KEY (64 hex chars)
docker compose up -d          # Postgres+pgvector, Redis, S3 mock
pnpm install
pnpm --filter @engage/db db:migrate
pnpm --filter @engage/db db:seed
pnpm --filter @engage/web dev       # http://localhost:3000
pnpm --filter @engage/worker dev    # second terminal
```

Sign in with the demo user from the seed (`demo@example.com`; the password is in `packages/db/src/seed.ts`, development only).

Run everything in containers instead: `docker compose --profile app up --build`.

> Local ports are Postgres **5433**, Redis **6380**, S3 mock **9090**, web **3000**. They are remapped so they do not collide with services already on your machine.

## Connect your channels (per workspace)

Open **Settings -> Billing & keys** and save credentials. They are encrypted and never shown again.

| Channel | Credentials | Point the provider at |
|---|---|---|
| WhatsApp | `meta_whatsapp`: `access_token`, `phone_number_id`, `app_secret`, `verify_token` | `/api/webhooks/whatsapp/<workspaceId>` |
| Email | `inbound_email/webhook_token`, `resend` key | `/api/webhooks/email/<workspaceId>?token=...` |
| Live chat | none | `<script src="https://YOUR_APP/widget.js" data-workspace="<workspaceId>"></script>` |
| Google Business Profile | set `GOOGLE_CLIENT_ID/SECRET`, then use **Connect Google** on the Google page | redirect URI `/api/gmb/callback` |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*` | `/api/webhooks/stripe` |

## Development

```powershell
pnpm typecheck    # all packages
pnpm test         # 64 tests; DB tests run on in-process Postgres (PGlite), no Docker needed
pnpm build
```

Database workflow: edit `packages/db/src/schema`, then `pnpm --filter @engage/db db:generate` and `db:migrate`. Refresh the Prisma reference with `node prisma/generate.mjs`.

## Quality and verification

- Unit and integration tests apply the real SQL migrations (including pgvector and HNSW) on PGlite.
- A Docker smoke test against real Postgres, Redis, S3 and the worker verified: cross-tenant access blocked, seat and workspace quota races, concurrent webhook dedupe (1 contact, 1 conversation), durable workflow resume executing once, presigned uploads, Stripe signature rejection, and both container images building and booting.
- Not yet verified live: Meta, Resend, Google, Stripe and LLM providers (needs real credentials).

## Security highlights
Per-workspace data scoping on every query, Postgres RLS policies, AES-256-GCM secrets vault, signed sessions, HMAC-verified webhooks, row-locked quota checks. See [SECURITY.md](SECURITY.md) for the full model and known gaps.

## Documentation

| Doc | Topic |
|---|---|
| [PRODUCT.md](PRODUCT.md) / [PRD.md](PRD.md) | What it does and the requirements |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, flows, design decisions |
| [DATABASE.md](DATABASE.md) | Tables, constraints, RLS, migrations |
| [API_GUIDELINES.md](API_GUIDELINES.md) | Auth, status codes, endpoint map, webhooks |
| [CODING_STANDARDS.md](CODING_STANDARDS.md) | Rules and conventions |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | UI tokens and components |
| [SECURITY.md](SECURITY.md) | Controls, gaps, checklist |
| [DEPLOYMENT.md](DEPLOYMENT.md) / [INFRASTRUCTURE.md](INFRASTRUCTURE.md) | Running it in production |
| [CLAUDE.md](CLAUDE.md) | Contributor and AI-assistant guide |
| `docs/superpowers/` | Original design spec and implementation plan |

## Roadmap
- Enforce RLS with a non-owner database role.
- Rate limiting, MFA and password reset.
- Live verification of third-party integrations, ESLint, browser end-to-end tests.
- Instagram / Facebook DMs and SMS.
