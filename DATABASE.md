# Database

PostgreSQL 16 with the `pgvector` extension. 41 tables (incl. `usage_events`), 8 enums. The runtime ORM is **Drizzle** (`packages/db/src/schema`); migrations are plain SQL in `packages/db/drizzle`. [`prisma/schema.prisma`](prisma/schema.prisma) is a generated, read-only reference of the same schema (see below).

## Conventions
- Primary keys: `uuid` with `gen_random_uuid()`.
- Timestamps: `timestamptz`, `created_at` / `updated_at` default `now()`.
- Every tenant table has `workspace_id uuid not null` with `ON DELETE CASCADE` to `workspaces`.
- Org-level tables (`subscriptions`, memberships) use `organization_id`.
- Enums are Postgres enums: `org_role`, `ws_role`, `funding_source`, `channel`, `conversation_status`, `direction`, `sender_type`, `workflow_run_status`.
- Money: `numeric(14,2)`. Bytes: `bigint`. Flexible data: `jsonb`.

## Table groups

| Group | Tables |
|---|---|
| Identity and tenancy | `users`, `organizations`, `organization_members`, `workspaces`, `workspace_members` (invites are signed tokens, no table) |
| Secrets and media | `workspace_secrets`, `media_assets` |
| Billing | `subscriptions`, `usage_events` |
| CRM | `contacts`, `contact_identities`, `tags`, `contact_tags`, `pipelines`, `pipeline_stages`, `deals`, `whatsapp_templates`, `broadcasts`, `broadcast_recipients` |
| Inbox | `conversations`, `messages`, `macros`, `sla_policies`, `csat_ratings`, `help_collections`, `help_articles` |
| Google Business Profile | `gmb_locations`, `gmb_reviews`, `gmb_review_comments`, `gmb_posts`, `gmb_approval_requests`, `gmb_approval_rules`, `gmb_rank_snapshots` |
| AI | `ai_agents`, `ai_workflows`, `ai_workflow_runs`, `ai_workflow_steps`, `knowledge_bases`, `knowledge_documents`, `knowledge_chunks`, `mcp_tools` |

Run `\dt` in psql or open `packages/db/src/schema/*.ts` for exact columns.

## Important constraints and indexes

| Object | Purpose |
|---|---|
| `organization_members (organization_id, user_id)` unique | One role per user per org |
| `contact_identities (workspace_id, channel, external_id)` unique | Idempotent contact resolution: one identity (phone, email, visitor id) maps to one contact per workspace |
| `gmb_locations (workspace_id, google_location_id)`, `gmb_reviews (workspace_id, google_review_id)` unique | Idempotent GBP sync |
| `workspace_secrets (workspace_id, provider, key_name)` unique | One secret per key |
| `subscriptions (organization_id)` unique | One subscription per org |
| `messages_ws_external_uq (workspace_id, external_id) where external_id is not null` | Provider redelivery cannot create duplicate messages |
| `messages_conv_idx (conversation_id, created_at)` | Conversation timeline |
| `csat_ratings` | One rating per conversation (checked in the API) |
| `knowledge_chunks` HNSW on `embedding vector(1536)` with cosine ops | Similarity search |
| `subscriptions.reported_overage jsonb` | Last metered usage sent to Stripe (delta reporting) |
| `workspaces_org_idx (organization_id)` | List workspaces per org |

## Row-level security
Migration `0002_rls_policies` enables RLS on 35 workspace-scoped tables with policy:

```sql
USING (current_setting('app.workspace_id', true) IS NULL
       OR current_setting('app.workspace_id', true) = ''
       OR workspace_id = current_setting('app.workspace_id', true)::uuid)
```

`withWorkspaceScope(workspaceId, fn)` sets `app.workspace_id` in a transaction. Policies are permissive when the setting is unset and are not `FORCE`d, so the table owner bypasses them. To enforce in production, connect the app as a non-owner role and run `ALTER TABLE ... FORCE ROW LEVEL SECURITY`. The tests prove isolation with a non-owner role.

## Migrations

| File | Change |
|---|---|
| `0000` | All tables and enums; `CREATE EXTENSION vector` |
| `0001` | `knowledge_bases.embedding_provider` |
| `0002` | RLS policies |
| `0003` | `subscriptions.reported_overage` |
| `0004` | `gmb_review_comments` |
| `0005` | Unique `messages (workspace_id, external_id)` |

```powershell
pnpm --filter @engage/db db:generate   # after editing src/schema/*.ts
pnpm --filter @engage/db db:migrate    # apply to DATABASE_URL
pnpm --filter @engage/db db:seed       # demo data (safe to re-run)
```

Rules: never edit an applied migration; add a new one. Name custom SQL migrations descriptively and keep them idempotent where practical.

## Prisma reference schema
`prisma/schema.prisma` is generated from the latest Drizzle snapshot by `node prisma/generate.mjs`. Use it for ERD tools and readability. **Do not run Prisma migrations against the database**; Drizzle owns the schema. Regenerate after every `db:generate`.

## Secrets vault
`workspace_secrets (workspace_id, provider, key_name)` stores AES-256-GCM `ciphertext` (iv and auth tag packed with it) and a masked `hint` (first and last characters). APIs return only the hint.
