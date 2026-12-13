# Product Overview

**Saas100 Engage 2.0** is a multi-tenant customer-engagement platform for agencies and small businesses. It replaces four separate tools with one workspace: a shared inbox, a WhatsApp CRM, Google Business Profile (GBP) reputation management, and AI agents with durable workflows.

## Who it is for

| Persona | Need |
|---|---|
| **Agency owner** | Run many client businesses from one login, control seats and spend per client, bill once. |
| **Support agent** | Answer email, live chat and WhatsApp from one inbox with macros, SLA timers and CSAT. |
| **Marketer / owner** | Run WhatsApp broadcasts to segments and keep Google reviews, posts and rankings under control. |
| **Client viewer** | See activity and approve Google posts or review replies without editing anything else. |

## Tenancy model

```
Organization (agency, billed)
 ├─ Members (org_owner / org_admin / org_member)
 └─ Workspaces (one per client business)
     └─ Members (ws_admin / ws_agent / ws_viewer)
```

- Billing, seats and quotas belong to the **organization**.
- All data (contacts, conversations, GBP, AI) belongs to a **workspace**.
- Org owners and admins act as `ws_admin` in every workspace of their org.

## Feature areas

### 1. Omnichannel inbox
- Channels: email (inbound webhook + Resend outbound), website live chat (embeddable widget), WhatsApp Cloud API.
- Conversation list with status, assignee, channel, SLA state; reply, internal note, resolve.
- Macros (canned replies), SLA policies (first response / resolution) with breach scan.
- CSAT: when a conversation is resolved, email/WhatsApp contacts get a 1-5 star link; ratings are stored per conversation (one rating each).
- Real-time updates over Server-Sent Events (`/api/events`).
- Public **Help Center** per workspace (`/help/<workspace-slug>`), with articles that can be indexed into an AI knowledge base.

### 2. WhatsApp CRM
- Contacts keyed by phone/email, resolved idempotently so webhooks never create duplicates.
- CSV import, contact merge, tags and custom fields.
- Deal pipelines with draggable stages.
- WhatsApp template management and **broadcasts** sent in rate-limited batches by the worker.

### 3. Google Business Profile
- Connect Google (OAuth), import locations, sync reviews.
- Reply to reviews, schedule posts, track keyword rankings (SerpAPI / DataForSEO, or a mock provider in dev).
- **Approval rules**: client viewers can approve posts and replies before they publish.
- Internal comments on reviews (visible to staff and viewers, never published).

### 4. AI agents, knowledge and workflows
- Agents with a model, system prompt and tools; models from OpenAI, Anthropic or Gemini.
- Knowledge bases with pgvector RAG; one embedding provider (OpenAI or Gemini, 1536 dimensions) fixed per base.
- Visual workflow builder (React Flow). Nodes include LLM, tool, condition, set-variable, `wait`, `human_approval`, `await_reply`.
- **Durable runs**: state is saved in Postgres; runs pause on `wait` / `human_approval` / `await_reply` and resume exactly once.
- Tools: webhook and MCP tool registry.

### 5. Plans, quotas and BYOK
- Plans: Free, Starter, Agency, Scale (Stripe Checkout, webhooks keep subscription state in sync).
- Quotas: seats, workspaces, AI credits, WhatsApp messages, storage. Seats, workspaces and AI credits hard-block at the limit; WhatsApp messages and storage can bill metered overage on paid plans.
- Warnings at 80% and 95% usage.
- **BYOK**: a workspace can bring its own OpenAI / Anthropic / Gemini key. BYOK usage is recorded but never counts against platform AI credits. All keys are AES-256-GCM encrypted and never sent back to the browser.

## Out of scope (today)
- Native mobile apps.
- Voice calls, SMS, Instagram/Facebook DMs.
- Marketplace billing and invoices beyond Stripe's hosted pages.
- Enforced Postgres row-level security by default (policies exist; see [SECURITY.md](SECURITY.md)).

## Success measures
- Time to first reply and SLA breach rate in the inbox.
- Broadcast delivery rate and reply rate.
- Review response time and average rating per location.
- Share of conversations resolved by AI or macros.
- Agency expansion: workspaces and seats per organization.

See [PRD.md](PRD.md) for requirements and acceptance criteria.
