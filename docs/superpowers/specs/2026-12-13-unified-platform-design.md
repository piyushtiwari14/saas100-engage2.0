# Saas100 Engage 2.0 — Unified Multi-Tenant Platform Design

## 1. Intent and Why

Combine the core capabilities of four open-source projects—**LibreDesk**, **wacrm**, **OpenGMB**, and **Coze Studio**—into a single, cohesive, multi-tenant SaaS codebase located in `Saas100 Engage/`.

Instead of running four separate applications across different languages and databases, agencies and businesses get one unified platform where:
- **Customer Support** (email, live chat, WhatsApp, SLAs, help center)
- **Sales & WhatsApp CRM** (contacts, Kanban pipelines, broadcasts)
- **Local Reputation & Google Business Profile** (reviews inbox, scheduled posts, approval rules, Maps rank tracking)
- **AI Agents & Workflows** (visual workflow builder, RAG knowledge bases, MCP/tool integrations)

all operate on a shared customer, conversation, and workspace data model—with agency/client multi-tenancy, hybrid quota/metered billing, and BYOK support built in from day one.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Single TypeScript Monorepo**: One `pnpm` + `turbo` codebase (`Saas100 Engage/`) containing the web app, dedicated background worker, database schema, AI/workflow engine, and channel adapters.
2. **Multi-Tenant Agency & Client Workspaces**: Agencies can create and manage multiple client workspaces, invite team members or client users with role-based access control (RBAC), and bill per agency/workspace plan and usage.
3. **Unified Contact & Conversation Core**: A customer who messages on WhatsApp, emails support, or leaves a Google review resolves to one `contact` record, with channel threads grouped under that contact.
4. **Core Feature Parity (v1 Scope)**:
   - *From LibreDesk*: Shared omnichannel inbox (Email, Live Chat widget, WhatsApp), SLA policies, macros/canned replies, auto-assignment, CSAT, and public Help Center.
   - *From wacrm*: Contact management with tags/custom fields, CSV import, Kanban sales pipelines/deals linked to conversations, and WhatsApp template broadcasts.
   - *From OpenGMB*: Google Business Profile location sync, reviews inbox with AI/template replies, posts calendar, human-in-the-loop approval rules, and local Maps rank tracking.
   - *From Coze Studio*: AI agent builder, RAG knowledge bases (`pgvector`), durable visual DAG workflow editor (`@xyflow/react`), prompt management, and MCP/webhook tool plugins.
5. **Reliable Async & Real-Time Execution**: Webhooks, bulk broadcasts, SLA breach checks, GMB syncing, and pausable multi-step AI workflows run in a dedicated background worker (`apps/worker`) backed by Redis queues, while real-time Inbox/Live Chat updates stream over SSE + Redis Pub/Sub.

### Non-Goals
- Replicating Coze Studio's Go/Thrift/OceanBase/RocketMQ/Volcengine microservice stack.
- Supporting unofficial WhatsApp Web scraping (official Meta WhatsApp Cloud API only).
- Building a custom SMTP/MTA mail server (integrates with transactional email providers/inbound webhooks).
- Supporting custom client domains (`CNAME` + automated SSL) for Help Centers in v1 (deferred post-v1).

### Anti-Goals
- **Cross-tenant data leakage**: Every tenant-owned query, cache key, Pub/Sub channel, and job payload must be strictly scoped by `workspace_id` (and `organization_id` where agency-level).
- **Channel silos**: Do not create separate `whatsapp_contacts`, `support_users`, and `gmb_reviewers` tables—unify them under `contacts` + `contact_identities`.
- **Exposing credentials**: Never return decrypted BYOK or channel secrets to the frontend.
- **Blocking web requests**: Never execute bulk broadcasts or multi-step LLM workflows inside Next.js API route lifecycles.

---

## 3. Constraints

- **Reference Repositories Untouched**: `libredesk/`, `OpenGMB/`, `wacrm/`, and `coze-studio/` remain read-only reference directories in the parent folder.
- **Windows Path-Length Safety**: Keep directory nesting clean and shallow to avoid Windows 260-character path issues.
- **Primary Data Store**: PostgreSQL 16+ with `pgvector` (source of truth for relational data and RAG embeddings).
- **Queue & Pub/Sub Store**: Redis (BullMQ job queues + Redis Pub/Sub for real-time SSE fan-out).
- **Object Storage**: S3-compatible storage (AWS S3 / Cloudflare R2 in production, MinIO in `docker-compose.yml` for local dev).
- **Runtime**: Node.js >= 22, `pnpm`, TypeScript.

---

## 4. Approaches Considered

1. **Modular Monolith (Single Next.js App)**
   - One Next.js App Router codebase with domain modules and an in-process job queue.
   - *Trade-off*: Simplest deployment, but long-running AI workflows and broadcast bursts compete with web request handling.
2. **TypeScript Monorepo (`apps/web` + `apps/worker` + `packages/*`) — CHOSEN**
   - Turborepo monorepo with `apps/web` (Next.js 16 + React 19 + Tailwind 4 + shadcn/ui), `apps/worker` (dedicated Node/TS worker), and shared `packages/db`, `packages/ai`, `packages/channels`, `packages/ui`.
   - *Trade-off*: Slightly more initial scaffolding, but isolates background execution from web traffic, scales `web` and `worker` independently in Docker, and keeps 100% shared TypeScript types and Drizzle schemas.
3. **Hybrid Go + Next.js**
   - Go backend (like LibreDesk/Coze Studio) + Next.js frontend.
   - *Trade-off*: Two languages/toolchains and slower reuse of OpenGMB/wacrm TypeScript patterns.

**Decision**: Approach 2 was selected by the user.

---

## 5. Finalized Architectural Decisions

### 5.1 Repository Layout (`Saas100 Engage/`)
```text
Saas100 Engage/
├── apps/
│   ├── web/                 # Next.js 16 App Router (Node.js container: UI, Auth, REST/Webhook APIs, SSE, Live Chat Widget)
│   └── worker/              # Dedicated Node.js worker container (BullMQ jobs, cron, durable AI workflow runner)
├── packages/
│   ├── db/                  # Drizzle ORM schema, migrations, tenant-scoped query helpers, seed
│   ├── ai/                  # LLM abstraction, RAG chunking/pgvector search, durable DAG workflow engine, MCP bridge
│   ├── channels/            # WhatsApp Cloud API, Email webhooks/SMTP, Live Chat, Google Business Profile API, RankProvider
│   └── ui/                  # Shared Tailwind 4 + shadcn/ui components
├── docker/
│   ├── web.Dockerfile
│   └── worker.Dockerfile
├── docker-compose.yml       # PostgreSQL 16 (pgvector), Redis, MinIO (S3-compatible) for local dev & self-hosting
├── turbo.json
└── package.json
```

### 5.2 Hosting, Real-Time & Storage (User-Finalized)
- **Docker-Based Node.js Containers**: `apps/web` and `apps/worker` are packaged as independently deployable Docker containers running Node.js (not Vercel serverless).
  - *Trade-off*: Requires container orchestration (Docker Compose, ECS, Fly.io, or Kubernetes) instead of zero-config serverless deploys, but eliminates serverless execution-time limits, enables persistent SSE connections, and cleanly separates web and worker scaling.
- **PostgreSQL + Redis Split**: PostgreSQL 16 (`pgvector`) is the single source of truth for all persistent state; Redis handles BullMQ job queues and Pub/Sub.
  - *Trade-off*: Adds Redis as a required runtime dependency alongside Postgres, but provides low-latency job scheduling, rate limiting, and horizontal SSE fan-out across multiple `apps/web` replicas.
- **Real-Time Transport (SSE + Redis Pub/Sub)**: New messages, conversation updates, and Live Chat widget events are published to workspace-scoped Redis Pub/Sub channels (`ws:{workspaceId}:events`) and streamed to clients via Server-Sent Events (SSE) from `apps/web`.
  - *Trade-off*: Unidirectional server-to-client push (client actions use standard HTTP POST/PATCH), avoiding the complexity of a separate WebSocket server while remaining horizontally scalable.
- **S3-Compatible Object Storage**: All binary assets (chat attachments, RAG documents, GMB post media, CSV imports) are stored in S3-compatible object storage (S3/R2 in prod, MinIO in `docker-compose.yml`) via presigned URLs, with metadata tracked in `media_assets`.
  - *Trade-off*: Requires S3 credentials and CORS configuration, but keeps `apps/web` and `apps/worker` stateless and independently scalable.

### 5.3 Multi-Tenancy, Auth & RBAC
- **Hierarchy**: `organizations` (agencies) → `workspaces` (client accounts) → `organization_members` / `workspace_members`.
- **Roles & Inheritance** *(Builder Call)*:
  - Organization level: `org_owner`, `org_admin`, `org_member`. `org_owner` and `org_admin` automatically inherit access to all workspaces within their organization; `org_member` only accesses workspaces they are explicitly assigned to via `workspace_members`.
  - Workspace level: `ws_admin`, `ws_agent`, `ws_viewer`. `ws_viewer` (client access) is read-only across Inbox/CRM/Analytics, except for approving/rejecting `gmb_approval_requests` and adding internal review comments.
- **Auth**: Session-based auth (email/password + OAuth/OIDC) with active `workspace_id` context verified against membership on every API request and SSE subscription.

### 5.4 Billing, Hybrid Quota Enforcement & BYOK (User-Finalized)
- **Subscription & Hybrid Quotas**: Billing is attached to `organizations` via Stripe (`stripe_customer_id`, `stripe_subscription_id`, `plan_tier`), with enforcement rules per resource:
  - **Seats & Workspaces (Hard-Block)**: Creating new workspaces or inviting members beyond plan limits is strictly blocked until the plan is upgraded.
  - **WhatsApp Messages & Storage (Configurable Metered Overages)**: Plans include base allowances; overages above the allowance are either blocked or billed via Stripe metered usage reporting, configurable per plan/tier.
  - **Platform AI Credits (Warning Thresholds + Hard-Block)**: Configurable warning thresholds (e.g., 80%, 95% notifications) with hard-blocking once the AI credit quota is reached.
- **BYOK (Bring Your Own Key)**:
  - Workspaces can supply their own LLM provider keys (OpenAI, Anthropic, Gemini) and channel credentials (Meta WhatsApp, Resend/SMTP, RankProvider).
  - BYOK usage **bypasses platform consumption-based AI credit deductions**, while **base subscription charges remain applicable**.
  - **Separate Usage Ledgers**: `usage_events` records `funding_source` (`platform` | `byok`) so platform-funded consumption (for billing/quotas) and BYOK consumption (for client analytics/auditing) are tracked separately.
- **Credential Security**: All BYOK and channel secrets are encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`), decrypted only inside `apps/web` server-side handlers or `apps/worker` jobs, and **never** returned to the frontend (UI only sees masked hints like `sk-...4a9f`).
  - *Trade-off*: Hybrid enforcement adds pre-flight quota guards and a Stripe metered-sync job, but protects platform margins on AI/seats while giving agencies flexible overage scaling and BYOK cost control.

### 5.5 Unified Domain Model (`packages/db`) & Builder Calls
- **Contacts & CRM**: `contacts`, `contact_identities` (`channel`, `external_id`), `tags`, `contact_tags`, `pipelines`, `pipeline_stages`, `deals`.
  - *Builder Call — Contact Linking*: Exact-match identities (matching email or E.164 phone) auto-link to an existing `contact` within the same `workspace_id`; fuzzy matches (e.g., GMB reviewer name) create a new contact with a manual merge UI in CRM.
- **Inbox & Support**: `conversations` (`channel`: `email | livechat | whatsapp | gmb_review`, `status`, `assignee_id`, `sla_due_at`), `messages` (`direction`, `sender_type`: `contact | agent | ai | system`, `body`, `media_asset_ids`), `macros`, `sla_policies`, `csat_ratings`.
  - *Builder Call — Threading*: Each `conversation` is bound to a single channel (`conversations.channel`), and all conversations for a customer are grouped under their unified `contact` profile.
- **Inbound Email** *(Builder Call)*: v1 uses **inbound email webhooks** (Resend/Postmark/Mailgun) with per-workspace reply-to/forwarding addresses; an adapter interface is preserved for future per-workspace IMAP polling.
- **Help Center & Routing** *(Builder Call)*: `help_collections`, `help_articles` served on platform routes (`/help/[workspaceSlug]`) in v1 (custom client `CNAME` domains deferred post-v1), and indexable into RAG knowledge bases.
- **Broadcasts**: `whatsapp_templates`, `broadcasts`, `broadcast_recipients` (batched and rate-limited by `apps/worker`).
- **Google Business Profile**: `gmb_locations`, `gmb_reviews` (linked to `conversations`), `gmb_posts`, `gmb_approval_rules`, `gmb_approval_requests`, `gmb_rank_snapshots`.
  - *Builder Call — Maps Rank Tracking*: Uses a `RankProvider` adapter interface (supporting DataForSEO / SerpApi via platform or BYO key, plus a mock provider in local dev).
- **AI Studio & Durable Workflows** *(Builder Call)*: `ai_agents`, `ai_workflows` (React Flow JSON DAG), `ai_workflow_runs` + `ai_workflow_steps` (persisted state in Postgres so `apps/worker` can pause on `wait`, `human_approval`, or `await_reply` nodes and resume via BullMQ/webhook triggers), `knowledge_bases`, `knowledge_documents`, `knowledge_chunks` (`vector(1536)` via `pgvector`), `mcp_tools`.

---

## 6. Left to the Builder

- Exact Drizzle column definitions, indexes, and SQL migrations.
- Concrete UI component hierarchy, navigation shell, and visual styling details.
- Choice of specific LLM SDK (e.g., Vercel AI SDK `ai` package) and email transport library (`nodemailer` / `resend`).
- Phased implementation plan and test suite structure (to be broken down via `writing-plans`).
