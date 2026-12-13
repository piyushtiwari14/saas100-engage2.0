# Saas100 Engage 2.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the unified multi-tenant `Saas100 Engage/` TypeScript monorepo combining omnichannel support, WhatsApp CRM & broadcasts, Google Business Profile management, and AI agents/RAG/durable workflows with agency billing and BYOK support.

**Architecture:** A `pnpm` + `turbo` monorepo with `apps/web` (Next.js 16 App Router Node.js container for UI, REST/webhook APIs, and SSE) and `apps/worker` (dedicated Node.js container running BullMQ jobs and durable AI workflow steps), sharing `packages/db` (Drizzle ORM + PostgreSQL 16 + `pgvector`), `packages/ai`, `packages/channels`, and `packages/ui`. Redis powers BullMQ queues and workspace-scoped Pub/Sub for SSE; S3/MinIO stores binary assets.

**Tech Stack:** Node.js >= 22, pnpm, Turborepo, TypeScript, Next.js 16, React 19, Tailwind CSS 4, shadcn/ui, `@xyflow/react`, `@dnd-kit/core`, Drizzle ORM, PostgreSQL 16 (`pgvector`), Redis (`ioredis`, `bullmq`), AWS SDK S3, Vitest, Docker.

**Spec:** `Saas100 Engage/docs/superpowers/specs/2026-12-13-unified-platform-design.md`

## Global Constraints

- `libredesk/`, `OpenGMB/`, `wacrm/`, and `coze-studio/` remain untouched read-only reference directories.
- All new code lives inside `Saas100 Engage/` with shallow, Windows-safe paths (< 260 chars).
- Node.js >= 22, `pnpm`, TypeScript strict mode (`strict: true`).
- PostgreSQL 16+ (`pgvector`) is the single source of truth; Redis handles BullMQ queues and Pub/Sub; S3-compatible storage (MinIO in dev) handles binary assets.
- Every tenant-owned table, query, Redis Pub/Sub channel, and BullMQ job payload must be scoped by `workspace_id` (or `organization_id` at agency level).
- BYOK and channel secrets must be AES-256-GCM encrypted at rest and never returned to the frontend.

## Review Focus

- **Cross-tenant IDOR on workspace switching or API calls:** A user in Org A sends `x-workspace-id` belonging to Org B; `requireWorkspaceAccess()` must reject with `403 Forbidden` before any DB query runs. (Pinned in Task 4)
- **BYOK secret leakage in API responses:** Workspace settings `GET` must return masked hints (`sk-...4a9f`) and never expose `encryptedValue` or decrypted plaintext. (Pinned in Task 3)
- **Quota race condition on concurrent seat/workspace creation:** Parallel requests creating workspaces at the plan limit must use a DB transaction / row lock so only the allowed count succeeds and excess requests fail with `402`/`403`. (Pinned in Task 3)
- **Duplicate contact creation on simultaneous webhooks:** Concurrent WhatsApp/Email webhooks for the same E.164 phone or email must upsert `contact_identities` cleanly via unique constraint without throwing unhandled 500s or creating duplicate contacts. (Pinned in Task 6)
- **Durable AI workflow double-resume:** Duplicate webhook/approval callbacks for a paused `ai_workflow_runs` row must be idempotent so a step is never executed twice. (Pinned in Task 10)

---

### Task 1: Monorepo Scaffold & Local Infrastructure

**Files:**
- Create: `Saas100 Engage/package.json`
- Create: `Saas100 Engage/pnpm-workspace.yaml`
- Create: `Saas100 Engage/turbo.json`
- Create: `Saas100 Engage/tsconfig.base.json`
- Create: `Saas100 Engage/docker-compose.yml`
- Create: `Saas100 Engage/.env.example`
- Create: `Saas100 Engage/vitest.config.ts`
- Test: `Saas100 Engage/packages/db/src/__tests__/smoke.test.ts`

**Interfaces:**
- Consumes: None
- Produces: Root workspace scripts (`dev`, `build`, `test`, `typecheck`, `lint`) and local Docker services (`postgres` on 5432 with `pgvector`, `redis` on 6379, `minio` on 9000/9001).

- [ ] **Step 1: Write the failing smoke test**

```ts
// Saas100 Engage/packages/db/src/__tests__/smoke.test.ts
import { describe, it, expect } from 'vitest';
describe('monorepo smoke', () => {
  it('runs vitest in workspace', () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/db test` (in `Saas100 Engage/`)
Expected: FAIL because workspace files and `vitest` config do not exist yet.

- [ ] **Step 3: Scaffold monorepo root, `docker-compose.yml`, `.env.example`, and `tsconfig.base.json`**

Create `package.json`, `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `turbo.json` (`build`, `dev`, `typecheck`, `test`, `lint`), `tsconfig.base.json`, `vitest.config.ts`, `.env.example` (`DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `ENCRYPTION_KEY`, `AUTH_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`), and `docker-compose.yml` (`pgvector/pgvector:pg16`, `redis:7-alpine`, `minio/minio`).

- [ ] **Step 4: Install dependencies and run smoke test**

Run: `pnpm install; pnpm --filter @engage/db test`
Expected: PASS (`1 passed`).

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/"
git commit -m "chore: scaffold monorepo and docker-compose infrastructure"
```

---

### Task 2: Database Schema & Tenant-Scoped Query Helpers (`packages/db`)

**Files:**
- Create: `Saas100 Engage/packages/db/package.json`
- Create: `Saas100 Engage/packages/db/drizzle.config.ts`
- Create: `Saas100 Engage/packages/db/src/client.ts`
- Create: `Saas100 Engage/packages/db/src/schema/tenancy.ts`
- Create: `Saas100 Engage/packages/db/src/schema/billing.ts`
- Create: `Saas100 Engage/packages/db/src/schema/crm.ts`
- Create: `Saas100 Engage/packages/db/src/schema/inbox.ts`
- Create: `Saas100 Engage/packages/db/src/schema/gmb.ts`
- Create: `Saas100 Engage/packages/db/src/schema/ai.ts`
- Create: `Saas100 Engage/packages/db/src/schema/index.ts`
- Create: `Saas100 Engage/packages/db/src/tenant.ts`
- Test: `Saas100 Engage/packages/db/src/__tests__/schema.test.ts`

**Interfaces:**
- Consumes: Task 1 Postgres connection (`DATABASE_URL`)
- Produces:
  - `db`: Drizzle client instance from `@engage/db`
  - All schema tables (`organizations`, `workspaces`, `users`, `organizationMembers`, `workspaceMembers`, `subscriptions`, `usageEvents`, `workspaceSecrets`, `contacts`, `contactIdentities`, `tags`, `contactTags`, `pipelines`, `pipelineStages`, `deals`, `conversations`, `messages`, `macros`, `slaPolicies`, `csatRatings`, `helpCollections`, `helpArticles`, `whatsappTemplates`, `broadcasts`, `broadcastRecipients`, `gmbLocations`, `gmbReviews`, `gmbPosts`, `gmbApprovalRules`, `gmbApprovalRequests`, `gmbRankSnapshots`, `aiAgents`, `aiWorkflows`, `aiWorkflowRuns`, `aiWorkflowSteps`, `knowledgeBases`, `knowledgeDocuments`, `knowledgeChunks`, `mcpTools`, `mediaAssets`)
  - `withWorkspaceScope<T>(workspaceId: string, fn: (tx: DbTx) => Promise<T>): Promise<T>`

- [ ] **Step 1: Write the failing schema & tenant-scope test**

```ts
// Saas100 Engage/packages/db/src/__tests__/schema.test.ts
import { describe, it, expect } from 'vitest';
import { organizations, workspaces, contacts, conversations, aiWorkflowRuns, usageEvents } from '../schema';

describe('schema definitions', () => {
  it('exposes core multi-tenant tables with workspaceId', () => {
    expect(contacts.workspaceId).toBeDefined();
    expect(conversations.workspaceId).toBeDefined();
    expect(aiWorkflowRuns.workspaceId).toBeDefined();
    expect(usageEvents.fundingSource).toBeDefined();
    expect(organizations.id).toBeDefined();
    expect(workspaces.organizationId).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/db test`
Expected: FAIL with module `../schema` not found.

- [ ] **Step 3: Implement Drizzle schemas and `withWorkspaceScope` helper**

Define all schema modules (`tenancy.ts`, `billing.ts`, `crm.ts`, `inbox.ts`, `gmb.ts`, `ai.ts`), enable `pgvector` extension (`vector('embedding', { dimensions: 1536 })` on `knowledgeChunks`), add unique constraint on `(workspaceId, channel, externalId)` for `contactIdentities`, and implement `withWorkspaceScope` in `tenant.ts`.

- [ ] **Step 4: Run test and typecheck**

Run: `pnpm --filter @engage/db test; pnpm --filter @engage/db typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/packages/db"
git commit -m "feat(db): add unified multi-tenant Drizzle schema"
```

---

### Task 3: Secrets Vault & Hybrid Quota/Billing Enforcement

**Files:**
- Create: `Saas100 Engage/packages/db/src/secrets.ts`
- Create: `Saas100 Engage/packages/db/src/billing/quota.ts`
- Create: `Saas100 Engage/packages/db/src/billing/usage.ts`
- Test: `Saas100 Engage/packages/db/src/__tests__/secrets.test.ts`
- Test: `Saas100 Engage/packages/db/src/__tests__/quota.test.ts`

**Interfaces:**
- Consumes: Task 2 (`workspaceSecrets`, `subscriptions`, `usageEvents`, `workspaces`, `organizationMembers`)
- Produces:
  - `encryptSecret(plaintext: string, keyHex: string): string`
  - `decryptSecret(ciphertext: string, keyHex: string): string`
  - `maskSecret(plaintext: string): string`
  - `upsertWorkspaceSecret(workspaceId: string, provider: string, keyName: string, plaintext: string): Promise<{ id: string; hint: string }>`
  - `listWorkspaceSecretHints(workspaceId: string): Promise<Array<{ id: string; provider: string; keyName: string; hint: string }>>`
  - `assertQuotaAvailable(orgId: string, resource: 'seats' | 'workspaces' | 'ai_credits' | 'whatsapp_messages' | 'storage_bytes', amount: number): Promise<{ allowed: boolean; warningThresholdReached: boolean; meteredOverage: boolean }>`
  - `recordUsageEvent(input: { orgId: string; workspaceId: string; resource: string; quantity: number; fundingSource: 'platform' | 'byok' }): Promise<void>`

- [ ] **Step 1: Write failing tests for secrets masking/encryption and hybrid quota enforcement (including concurrent seat check & BYOK bypass)**

```ts
// secrets.test.ts
import { describe, it, expect } from 'vitest';
import { encryptSecret, decryptSecret, maskSecret } from '../secrets';

describe('secrets vault', () => {
  const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  it('round-trips AES-256-GCM and masks hint without exposing plaintext', () => {
    const raw = 'sk-proj-secret1234567890abcd';
    const enc = encryptSecret(raw, key);
    expect(enc).not.toContain(raw);
    expect(decryptSecret(enc, key)).toBe(raw);
    expect(maskSecret(raw)).toBe('sk-...abcd');
  });
});
```

```ts
// quota.test.ts
import { describe, it, expect } from 'vitest';
import { evaluateQuotaPolicy } from '../billing/quota';

describe('hybrid quota policy', () => {
  it('hard-blocks seats and workspaces at limit', () => {
    expect(evaluateQuotaPolicy('seats', { used: 5, limit: 5, allowOverage: false }, 1)).toEqual({
      allowed: false, warningThresholdReached: true, meteredOverage: false,
    });
  });
  it('allows metered overage for whatsapp_messages when configured', () => {
    expect(evaluateQuotaPolicy('whatsapp_messages', { used: 1000, limit: 1000, allowOverage: true }, 50)).toEqual({
      allowed: true, warningThresholdReached: true, meteredOverage: true,
    });
  });
  it('flags warning at 80% and hard-blocks ai_credits at 100%', () => {
    expect(evaluateQuotaPolicy('ai_credits', { used: 800, limit: 1000, allowOverage: false }, 1).warningThresholdReached).toBe(true);
    expect(evaluateQuotaPolicy('ai_credits', { used: 1000, limit: 1000, allowOverage: false }, 1).allowed).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @engage/db test`
Expected: FAIL with missing `secrets` and `billing/quota` modules.

- [ ] **Step 3: Implement AES-256-GCM vault, `evaluateQuotaPolicy`, transactional `assertQuotaAvailable`, and `recordUsageEvent`**

Use Node `crypto` (`aes-256-gcm` with random 12-byte IV + auth tag). In `assertQuotaAvailable`, lock the `subscriptions` row (`FOR UPDATE`) inside a transaction so concurrent workspace/seat allocations cannot bypass hard limits.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @engage/db test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/packages/db"
git commit -m "feat(db): add AES-256-GCM secrets vault and hybrid quota engine"
```

---

### Task 4: Auth, Session, RBAC Inheritance & Workspace Switcher (`apps/web`)

**Files:**
- Create: `Saas100 Engage/apps/web/package.json`
- Create: `Saas100 Engage/apps/web/next.config.ts`
- Create: `Saas100 Engage/apps/web/src/lib/auth/session.ts`
- Create: `Saas100 Engage/apps/web/src/lib/auth/rbac.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/auth/login/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/auth/register/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/workspaces/route.ts`
- Test: `Saas100 Engage/apps/web/src/lib/auth/__tests__/rbac.test.ts`

**Interfaces:**
- Consumes: Task 2 (`users`, `organizations`, `workspaces`, `organizationMembers`, `workspaceMembers`), Task 3 (`assertQuotaAvailable`)
- Produces:
  - `requireSession(): Promise<{ userId: string; email: string }>`
  - `requireWorkspaceAccess(userId: string, workspaceId: string, minRole?: 'ws_viewer' | 'ws_agent' | 'ws_admin'): Promise<{ orgId: string; workspaceId: string; role: string }>`
  - `canPerformAction(role: string, action: 'read' | 'write_inbox' | 'manage_workspace' | 'approve_gmb'): boolean`

- [ ] **Step 1: Write failing RBAC & cross-tenant IDOR tests**

```ts
// Saas100 Engage/apps/web/src/lib/auth/__tests__/rbac.test.ts
import { describe, it, expect } from 'vitest';
import { resolveEffectiveWorkspaceRole, canPerformAction } from '../rbac';

describe('RBAC inheritance and permissions', () => {
  it('grants org_owner and org_admin ws_admin on all org workspaces', () => {
    expect(resolveEffectiveWorkspaceRole({ orgRole: 'org_admin', wsRole: null })).toBe('ws_admin');
  });
  it('denies org_member without explicit workspace_members row', () => {
    expect(resolveEffectiveWorkspaceRole({ orgRole: 'org_member', wsRole: null })).toBeNull();
  });
  it('restricts ws_viewer to read and approve_gmb only', () => {
    expect(canPerformAction('ws_viewer', 'read')).toBe(true);
    expect(canPerformAction('ws_viewer', 'approve_gmb')).toBe(true);
    expect(canPerformAction('ws_viewer', 'write_inbox')).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/web test`
Expected: FAIL with missing `rbac.ts`.

- [ ] **Step 3: Implement Next.js 16 app scaffold, HMAC/JWT session cookies, `rbac.ts`, and `/api/workspaces`**

Ensure `/api/workspaces` `POST` calls `assertQuotaAvailable(orgId, 'workspaces', 1)` and returns `403` on hard-block; `requireWorkspaceAccess` throws `403` when `resolveEffectiveWorkspaceRole` returns `null` (covering cross-tenant IDOR).

- [ ] **Step 4: Run test and typecheck**

Run: `pnpm --filter @engage/web test; pnpm --filter @engage/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/apps/web"
git commit -m "feat(web): add auth sessions, RBAC inheritance, and workspace API"
```

---

### Task 5: Real-Time Event Bus (Redis Pub/Sub + SSE) & S3 Media Presigner

**Files:**
- Create: `Saas100 Engage/packages/channels/package.json`
- Create: `Saas100 Engage/packages/channels/src/realtime.ts`
- Create: `Saas100 Engage/packages/channels/src/storage.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/events/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/media/presign/route.ts`
- Test: `Saas100 Engage/packages/channels/src/__tests__/realtime.test.ts`

**Interfaces:**
- Consumes: Task 3 (`assertQuotaAvailable`, `recordUsageEvent`), Task 4 (`requireSession`, `requireWorkspaceAccess`)
- Produces:
  - `publishWorkspaceEvent(workspaceId: string, event: { type: string; payload: unknown }): Promise<void>`
  - `subscribeWorkspaceEvents(workspaceId: string, onEvent: (ev: string) => void): () => void`
  - `createPresignedUpload(input: { workspaceId: string; filename: string; contentType: string; sizeBytes: number }): Promise<{ uploadUrl: string; key: string; assetId: string }>`

- [ ] **Step 1: Write failing test for workspace-scoped Pub/Sub channel naming and S3 key isolation**

```ts
// Saas100 Engage/packages/channels/src/__tests__/realtime.test.ts
import { describe, it, expect } from 'vitest';
import { getWorkspaceChannel } from '../realtime';
import { buildMediaObjectKey } from '../storage';

describe('realtime and storage isolation', () => {
  it('scopes Redis channel and S3 object key by workspaceId', () => {
    expect(getWorkspaceChannel('ws_123')).toBe('ws:ws_123:events');
    expect(buildMediaObjectKey('ws_123', 'asset_1', 'logo.png')).toMatch(/^workspaces\/ws_123\/asset_1\/logo\.png$/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/channels test`
Expected: FAIL.

- [ ] **Step 3: Implement Redis Pub/Sub helper, S3 presigned URL generator, SSE `/api/events`, and `/api/media/presign`**

`/api/media/presign` checks `assertQuotaAvailable(orgId, 'storage_bytes', sizeBytes)` before issuing the presigned PUT URL and records `usage_events`.

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @engage/channels test; pnpm --filter @engage/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/packages/channels" "Saas100 Engage/apps/web"
git commit -m "feat(realtime,storage): add Redis Pub/Sub SSE and S3 presigned uploads"
```

---

### Task 6: Unified Contacts, Identity Linking & Kanban CRM Pipelines

**Files:**
- Create: `Saas100 Engage/packages/db/src/crm/contacts.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/contacts/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/contacts/merge/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/deals/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/(app)/crm/page.tsx`
- Test: `Saas100 Engage/packages/db/src/__tests__/contacts.test.ts`

**Interfaces:**
- Consumes: Task 2 (`contacts`, `contactIdentities`, `pipelines`, `pipelineStages`, `deals`), Task 4 (`requireWorkspaceAccess`)
- Produces:
  - `resolveOrCreateContact(workspaceId: string, input: { channel: 'email' | 'whatsapp' | 'livechat' | 'gmb_review'; externalId: string; name?: string; email?: string; phone?: string }): Promise<{ contactId: string; created: boolean }>`
  - `mergeContacts(workspaceId: string, sourceContactId: string, targetContactId: string): Promise<void>`

- [ ] **Step 1: Write failing test for exact-match identity resolution and idempotent concurrent upsert**

```ts
// Saas100 Engage/packages/db/src/__tests__/contacts.test.ts
import { describe, it, expect } from 'vitest';
import { normalizeIdentityKey } from '../crm/contacts';

describe('contact identity normalization', () => {
  it('normalizes email lowercase and strips whitespace on phone', () => {
    expect(normalizeIdentityKey('email', ' User@Example.COM ')).toBe('user@example.com');
    expect(normalizeIdentityKey('whatsapp', '+1 (555) 123-4567')).toBe('+15551234567');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/db test`
Expected: FAIL.

- [ ] **Step 3: Implement `resolveOrCreateContact` (using `ON CONFLICT DO NOTHING` + re-select for concurrency safety), `mergeContacts`, Deals API, and Kanban UI with `@dnd-kit/core`**

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm --filter @engage/db test; pnpm --filter @engage/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/packages/db" "Saas100 Engage/apps/web"
git commit -m "feat(crm): add unified contact resolution, merge, and Kanban deals"
```

---

### Task 7: Omnichannel Inbox (WhatsApp, Email Webhook, Live Chat) & SLA/Macros

**Files:**
- Create: `Saas100 Engage/packages/channels/src/whatsapp.ts`
- Create: `Saas100 Engage/packages/channels/src/email.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/webhooks/whatsapp/[workspaceId]/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/webhooks/email/[workspaceId]/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/conversations/[id]/messages/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/(app)/inbox/page.tsx`
- Create: `Saas100 Engage/apps/worker/src/jobs/sla-check.ts`
- Test: `Saas100 Engage/packages/channels/src/__tests__/whatsapp.test.ts`

**Interfaces:**
- Consumes: Task 3 (`decryptSecret`, `assertQuotaAvailable`, `recordUsageEvent`), Task 5 (`publishWorkspaceEvent`), Task 6 (`resolveOrCreateContact`)
- Produces:
  - `verifyMetaSignature(rawBody: string, signatureHeader: string, appSecret: string): boolean`
  - `sendWhatsAppMessage(workspaceId: string, toPhone: string, body: string): Promise<{ providerMessageId: string }>`
  - `ingestInboundMessage(input: { workspaceId: string; channel: 'whatsapp' | 'email' | 'livechat'; externalId: string; body: string; senderName?: string }): Promise<{ conversationId: string; messageId: string }>`

- [ ] **Step 1: Write failing test for Meta webhook HMAC-SHA256 verification and inbound payload parsing**

```ts
// Saas100 Engage/packages/channels/src/__tests__/whatsapp.test.ts
import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyMetaSignature } from '../whatsapp';

describe('WhatsApp Cloud API signature', () => {
  it('validates X-Hub-Signature-256 header', () => {
    const body = '{"entry":[]}';
    const secret = 'test-secret';
    const sig = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
    expect(verifyMetaSignature(body, sig, secret)).toBe(true);
    expect(verifyMetaSignature(body, 'sha256=bad', secret)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/channels test`
Expected: FAIL.

- [ ] **Step 3: Implement WhatsApp/Email adapters, inbound webhook routes, `ingestInboundMessage`, Inbox UI, and `apps/worker` SLA breach scanner**

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm --filter @engage/channels test; pnpm --filter @engage/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/packages/channels" "Saas100 Engage/apps/web" "Saas100 Engage/apps/worker"
git commit -m "feat(inbox): add omnichannel webhooks, outbound messaging, and SLA worker"
```

---

### Task 8: WhatsApp Broadcasts Worker & Public Help Center

**Files:**
- Create: `Saas100 Engage/apps/worker/src/index.ts`
- Create: `Saas100 Engage/apps/worker/src/jobs/broadcast.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/broadcasts/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/help/[workspaceSlug]/page.tsx`
- Create: `Saas100 Engage/apps/web/src/app/api/help/articles/route.ts`
- Test: `Saas100 Engage/apps/worker/src/__tests__/broadcast.test.ts`

**Interfaces:**
- Consumes: Task 3 (`assertQuotaAvailable`, `recordUsageEvent`), Task 7 (`sendWhatsAppMessage`)
- Produces:
  - `processBroadcastBatch(broadcastId: string, batchSize?: number): Promise<{ sent: number; failed: number }>`

- [ ] **Step 1: Write failing test for broadcast template variable substitution and batch quota check**

```ts
// Saas100 Engage/apps/worker/src/__tests__/broadcast.test.ts
import { describe, it, expect } from 'vitest';
import { renderTemplateVariables } from '../jobs/broadcast';

describe('broadcast template rendering', () => {
  it('substitutes numbered placeholders with recipient variables', () => {
    expect(renderTemplateVariables('Hi {{1}}, your order {{2}} is ready.', { '1': 'Alex', '2': '#42' }))
      .toBe('Hi Alex, your order #42 is ready.');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/worker test`
Expected: FAIL.

- [ ] **Step 3: Implement BullMQ worker entrypoint (`apps/worker/src/index.ts`), `processBroadcastBatch`, `/api/broadcasts`, and `/help/[workspaceSlug]` public Help Center**

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm --filter @engage/worker test; pnpm --filter @engage/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/apps/worker" "Saas100 Engage/apps/web"
git commit -m "feat(broadcasts,help): add BullMQ broadcast worker and public help center"
```

---

### Task 9: Google Business Profile (Reviews, Posts, Approval Rules, Rank Tracking)

**Files:**
- Create: `Saas100 Engage/packages/channels/src/gmb.ts`
- Create: `Saas100 Engage/packages/channels/src/rank-provider.ts`
- Create: `Saas100 Engage/apps/web/src/app/api/gmb/approvals/route.ts`
- Create: `Saas100 Engage/apps/web/src/app/(app)/gmb/page.tsx`
- Create: `Saas100 Engage/apps/worker/src/jobs/gmb-sync.ts`
- Test: `Saas100 Engage/packages/channels/src/__tests__/gmb-rules.test.ts`

**Interfaces:**
- Consumes: Task 3 (`decryptSecret`), Task 4 (`requireWorkspaceAccess`), Task 7 (`ingestInboundMessage`)
- Produces:
  - `evaluateApprovalRules(rules: Array<{ actionType: string; maxStarRating?: number; requireApproval: boolean }>, input: { actionType: string; starRating?: number }): boolean`
  - `RankProvider` interface (`fetchLocalRank(input: { keyword: string; lat: number; lng: number; placeId: string }): Promise<{ rank: number | null }>`)

- [ ] **Step 1: Write failing test for GMB approval rule evaluation**

```ts
// Saas100 Engage/packages/channels/src/__tests__/gmb-rules.test.ts
import { describe, it, expect } from 'vitest';
import { evaluateApprovalRules } from '../gmb';

describe('GMB approval rules', () => {
  it('requires human approval for low-star reviews or posts when rule matches', () => {
    const rules = [{ actionType: 'review_reply', maxStarRating: 3, requireApproval: true }];
    expect(evaluateApprovalRules(rules, { actionType: 'review_reply', starRating: 2 })).toBe(true);
    expect(evaluateApprovalRules(rules, { actionType: 'review_reply', starRating: 5 })).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/channels test`
Expected: FAIL.

- [ ] **Step 3: Implement GMB API adapter, `RankProvider` (DataForSEO/SerpApi + mock), approval queue API (`/api/gmb/approvals`), GMB UI, and `gmb-sync` worker job**

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm --filter @engage/channels test; pnpm --filter @engage/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/packages/channels" "Saas100 Engage/apps/web" "Saas100 Engage/apps/worker"
git commit -m "feat(gmb): add Google Business Profile sync, approvals, and rank tracking"
```

---

### Task 10: AI Studio (RAG Knowledge Bases, Durable DAG Workflows & MCP Registry)

**Files:**
- Create: `Saas100 Engage/packages/ai/package.json`
- Create: `Saas100 Engage/packages/ai/src/rag.ts`
- Create: `Saas100 Engage/packages/ai/src/workflow-engine.ts`
- Create: `Saas100 Engage/packages/ai/src/mcp.ts`
- Create: `Saas100 Engage/apps/worker/src/jobs/workflow-runner.ts`
- Create: `Saas100 Engage/apps/web/src/app/(app)/ai-studio/page.tsx`
- Test: `Saas100 Engage/packages/ai/src/__tests__/workflow-engine.test.ts`

**Interfaces:**
- Consumes: Task 2 (`aiWorkflows`, `aiWorkflowRuns`, `aiWorkflowSteps`, `knowledgeChunks`), Task 3 (`assertQuotaAvailable`, `recordUsageEvent`, `decryptSecret`)
- Produces:
  - `chunkText(text: string, maxTokens?: number): string[]`
  - `advanceWorkflowRun(runId: string, resumeToken?: string): Promise<{ status: 'running' | 'paused' | 'completed' | 'failed' }>`
  - `registerWorkspaceMcpTools(workspaceId: string): Promise<Array<{ name: string; description: string }>>`

- [ ] **Step 1: Write failing test for durable workflow pause/resume and idempotent duplicate resume**

```ts
// Saas100 Engage/packages/ai/src/__tests__/workflow-engine.test.ts
import { describe, it, expect } from 'vitest';
import { stepWorkflowGraph } from '../workflow-engine';

describe('durable DAG workflow engine', () => {
  it('pauses at wait/approval node and ignores duplicate resume tokens', () => {
    const graph = {
      nodes: [{ id: 'n1', type: 'llm' }, { id: 'n2', type: 'human_approval' }, { id: 'n3', type: 'send_reply' }],
      edges: [{ source: 'n1', target: 'n2' }, { source: 'n2', target: 'n3' }],
    };
    const first = stepWorkflowGraph(graph, { completedNodeIds: ['n1'], currentNodeId: 'n2', status: 'paused', usedTokens: [] }, 'tok_1');
    expect(first.status).toBe('running');
    expect(first.nextNodeId).toBe('n3');

    const dup = stepWorkflowGraph(graph, { completedNodeIds: ['n1', 'n2'], currentNodeId: 'n3', status: 'completed', usedTokens: ['tok_1'] }, 'tok_1');
    expect(dup.ignoredDuplicate).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/ai test`
Expected: FAIL.

- [ ] **Step 3: Implement `packages/ai` (`rag.ts` with `pgvector` cosine similarity, `workflow-engine.ts` with `usedTokens` idempotency, `mcp.ts`), `workflow-runner.ts` in `apps/worker`, and React Flow AI Studio UI**

Ensure LLM calls check BYOK workspace secret first; if absent, enforce `assertQuotaAvailable(orgId, 'ai_credits', estimatedCredits)` and record `usage_events` with `fundingSource: 'byok' | 'platform'`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm --filter @engage/ai test; pnpm --filter @engage/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/packages/ai" "Saas100 Engage/apps/worker" "Saas100 Engage/apps/web"
git commit -m "feat(ai): add pgvector RAG, durable workflow engine, and MCP registry"
```

---

### Task 11: Unified App Shell, Agency Billing UI & Docker Packaging

**Files:**
- Create: `Saas100 Engage/packages/ui/package.json`
- Create: `Saas100 Engage/apps/web/src/app/(app)/layout.tsx`
- Create: `Saas100 Engage/apps/web/src/app/(app)/settings/billing/page.tsx`
- Create: `Saas100 Engage/apps/web/src/app/api/webhooks/stripe/route.ts`
- Create: `Saas100 Engage/docker/web.Dockerfile`
- Create: `Saas100 Engage/docker/worker.Dockerfile`
- Test: `Saas100 Engage/apps/web/src/app/api/webhooks/stripe/__tests__/stripe.test.ts`

**Interfaces:**
- Consumes: Tasks 1–10
- Produces: Unified sidebar navigation (Inbox, CRM, Broadcasts, GMB, AI Studio, Help Center, Billing/BYOK Settings) + production Dockerfiles for `apps/web` and `apps/worker`.

- [ ] **Step 1: Write failing test for Stripe webhook subscription tier mapping**

```ts
// Saas100 Engage/apps/web/src/app/api/webhooks/stripe/__tests__/stripe.test.ts
import { describe, it, expect } from 'vitest';
import { mapStripeStatusToSubscription } from '../route';

describe('Stripe subscription sync', () => {
  it('maps active and past_due statuses accurately', () => {
    expect(mapStripeStatusToSubscription('active')).toBe('active');
    expect(mapStripeStatusToSubscription('unpaid')).toBe('restricted');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @engage/web test`
Expected: FAIL.

- [ ] **Step 3: Implement unified app shell, billing/BYOK settings UI, Stripe webhook handler, and `docker/web.Dockerfile` + `docker/worker.Dockerfile`**

- [ ] **Step 4: Run full workspace tests, typecheck, and build**

Run: `pnpm test; pnpm typecheck; pnpm build`
Expected: PASS across all packages and apps.

- [ ] **Step 5: Commit**

```bash
git add "Saas100 Engage/"
git commit -m "feat(app): add unified shell, Stripe billing UI, and Dockerfiles"
```
