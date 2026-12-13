# Product Requirements Document

Status: v2.0 baseline implemented on branch `feat/unified-platform`. Companion docs: [PRODUCT.md](PRODUCT.md), [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. Goal
Give agencies one platform to run customer conversations, WhatsApp marketing, Google reputation and AI automation for many client businesses, with per-client isolation and plan-based limits.

## 2. Users and roles

| Level | Role | Can |
|---|---|---|
| Organization | `org_owner` | Everything, billing, members, all workspaces |
| Organization | `org_admin` | Everything except ownership transfer; acts as `ws_admin` in every workspace |
| Organization | `org_member` | Only workspaces where explicitly added |
| Workspace | `ws_admin` | Settings, secrets, members, all data |
| Workspace | `ws_agent` | Inbox, CRM, broadcasts, GBP, AI use; no workspace settings |
| Workspace | `ws_viewer` | Read, plus approve GBP items and comment on reviews |

## 3. Functional requirements

### FR-1 Accounts and tenancy
- FR-1.1 Register creates a user, an organization (free plan), and a first workspace.
- FR-1.2 Login sets a signed, HttpOnly session cookie; the active workspace is chosen via `engage_ws` cookie or `x-workspace-id` header.
- FR-1.3 Every request to a workspace endpoint verifies membership; an unknown workspace and a forbidden one return the same 403.
- FR-1.4 Members are invited with a signed, expiring link; accepting is blocked when no seat is free.

### FR-2 Inbox
- FR-2.1 Inbound email, live chat and WhatsApp messages create or update a contact, an open conversation and a message.
- FR-2.2 The same provider message id never creates a second message, even under concurrent delivery.
- FR-2.3 Concurrent inbound messages from one contact on one channel share one open conversation.
- FR-2.4 Agents reply on the conversation's own channel; WhatsApp replies consume quota.
- FR-2.5 Resolving a conversation sends a CSAT link (best effort); a conversation can be rated once.
- FR-2.6 New messages appear live for connected agents (SSE).

### FR-3 CRM
- FR-3.1 CSV import creates or links contacts and reports created / linked / skipped counts.
- FR-3.2 Contact merge moves conversations, deals and fields to the surviving contact.
- FR-3.3 A default pipeline with five stages exists per workspace; deals move between stages.
- FR-3.4 Broadcasts target a segment, use an approved template, and send in batches with per-message status.

### FR-4 Google Business Profile
- FR-4.1 OAuth connect stores the refresh token as an encrypted workspace secret; the OAuth `state` is HMAC-signed.
- FR-4.2 Locations can be discovered from Google and added.
- FR-4.3 Reviews sync on a 15-minute schedule; staff reply from the app.
- FR-4.4 Posts and review replies can require approval; viewers can approve.
- FR-4.5 Keyword rank snapshots are stored per location.

### FR-5 AI
- FR-5.1 A workspace key (BYOK) is used first; otherwise the platform key is used and AI credits are charged.
- FR-5.2 Knowledge documents are chunked and embedded; retrieval uses cosine distance (HNSW index).
- FR-5.3 Workflow runs survive restarts; pausing nodes resume once even if the resume action is repeated or concurrent.
- FR-5.4 Published help articles can be indexed into a knowledge base.

### FR-6 Billing and quotas
- FR-6.1 Plan limits: see table below. Hard resources block at the limit under concurrency (row-locked check).
- FR-6.2 Stripe webhooks (signature verified, 5-minute tolerance) update plan and status.
- FR-6.3 Metered overage for WhatsApp and storage is reported to Stripe hourly, as deltas only.
- FR-6.4 Users see usage meters and 80% / 95% warnings.

| Plan | Seats | Workspaces | AI credits | WhatsApp msgs | Storage | Overage |
|---|---|---|---|---|---|---|
| Free | 3 | 1 | 1,000 | 1,000 | 1 GB | No |
| Starter | 5 | 3 | 10,000 | 5,000 | 10 GB | No |
| Agency | 25 | 15 | 100,000 | 50,000 | 100 GB | WhatsApp, storage |
| Scale | 100 | 100 | 1,000,000 | 500,000 | 1,000 GB | WhatsApp, storage |

## 4. Non-functional requirements
- **Isolation**: every tenant table, query, Redis channel and job payload carries `workspace_id`.
- **Secrets**: channel and BYOK secrets are AES-256-GCM encrypted at rest and never returned by any API.
- **Idempotency**: webhooks and queue jobs are safe to redeliver.
- **Performance**: inbox list and webhook ingest respond in under 500 ms at p95 for a 50k-message workspace (index-backed queries).
- **Availability**: web and worker are stateless; state lives in Postgres, Redis and S3.
- **Testability**: database logic is tested against a real in-process Postgres (PGlite + pgvector) using the real migrations.

## 5. Acceptance (verified in the Docker smoke test)
- Cross-org workspace access returns 403; no session returns 401.
- 4 concurrent invites at a 3-seat limit: exactly the available seats succeed.
- 5 concurrent workspace creates at limit: exactly the remaining slots succeed.
- 8 concurrent webhooks for a new contact: 1 contact, 1 conversation; a message id redelivered 6 times stores once.
- A workflow paused at `human_approval` completes after 4 concurrent resume requests with the next node executed once.
- Presigned upload to object storage succeeds; secrets API returns only masked hints.

## 6. Open items
- Live verification against Meta, Resend, Google, Stripe and LLM providers (needs real credentials).
- Enforce row-level security in production (non-owner DB role + `FORCE ROW LEVEL SECURITY`).
- Linting, end-to-end browser tests, rate limiting on public endpoints.
