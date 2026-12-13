import { describe, it, expect, vi } from 'vitest';
import { eq, sql, cosineDistance } from 'drizzle-orm';

vi.mock('../client', async () => {
  const { createTestDb } = await import('../testing/pglite');
  return { db: await createTestDb() };
});

import { db as rawDb } from '../client';
import { seedTenant } from '../testing/pglite';
import { resolveOrCreateContact, mergeContacts } from '../crm/contacts';
import { QuotaExceededError, withQuota, assertQuotaAvailable } from '../billing/quota';
import * as s from '../schema';

const db = rawDb as any;

describe('migrations (real SQL on PGlite + pgvector)', () => {
  it('create all tables and support vector cosine search', async () => {
    const { workspaceId } = await seedTenant(db);
    const [kb] = await db.insert(s.knowledgeBases).values({ workspaceId, name: 'kb' }).returning();
    const [doc] = await db.insert(s.knowledgeDocuments).values({ workspaceId, knowledgeBaseId: kb.id, title: 'd' }).returning();
    const vec = (hot: number) => Array.from({ length: 1536 }, (_, i) => (i === hot ? 1 : 0));
    await db.insert(s.knowledgeChunks).values([
      { workspaceId, documentId: doc.id, position: 0, content: 'A', embedding: vec(0) },
      { workspaceId, documentId: doc.id, position: 1, content: 'B', embedding: vec(1) },
    ]);
    const rows = await db.select({ c: s.knowledgeChunks.content }).from(s.knowledgeChunks).orderBy(cosineDistance(s.knowledgeChunks.embedding, vec(1))).limit(1);
    expect(rows[0].c).toBe('B');
    expect(kb.embeddingProvider).toBe('openai');
  });
});

describe('resolveOrCreateContact', () => {
  it('is idempotent and links by exact email / phone', async () => {
    const { workspaceId } = await seedTenant(db);
    const a = await resolveOrCreateContact(workspaceId, { channel: 'email', externalId: ' Sam@X.com ', name: 'Sam' });
    const b = await resolveOrCreateContact(workspaceId, { channel: 'email', externalId: 'sam@x.com' });
    expect(a.created).toBe(true);
    expect(b).toEqual({ contactId: a.contactId, created: false });
    // WhatsApp message carrying the same email links to the same contact
    const c = await resolveOrCreateContact(workspaceId, { channel: 'whatsapp', externalId: '+1 555 000 1111', email: 'sam@x.com' });
    expect(c.contactId).toBe(a.contactId);
  });
  it('does not create duplicates under concurrent calls', async () => {
    const { workspaceId } = await seedTenant(db);
    const rs = await Promise.all(Array.from({ length: 6 }, () => resolveOrCreateContact(workspaceId, { channel: 'whatsapp', externalId: '+15559990000' })));
    expect(new Set(rs.map((r) => r.contactId)).size).toBe(1);
    const n = await db.select({ n: sql<number>`count(*)::int` }).from(s.contacts).where(eq(s.contacts.workspaceId, workspaceId));
    expect(n[0].n).toBe(1);
  });
  it('never links across workspaces', async () => {
    const t1 = await seedTenant(db), t2 = await seedTenant(db);
    const a = await resolveOrCreateContact(t1.workspaceId, { channel: 'email', externalId: 'x@y.com' });
    const b = await resolveOrCreateContact(t2.workspaceId, { channel: 'email', externalId: 'x@y.com' });
    expect(a.contactId).not.toBe(b.contactId);
  });
  it('mergeContacts moves identities and removes source', async () => {
    const { workspaceId } = await seedTenant(db);
    const a = await resolveOrCreateContact(workspaceId, { channel: 'email', externalId: 'a@x.com' });
    const b = await resolveOrCreateContact(workspaceId, { channel: 'livechat', externalId: 'visitor-12345' });
    await mergeContacts(workspaceId, b.contactId, a.contactId);
    const ids = await db.select().from(s.contactIdentities).where(eq(s.contactIdentities.contactId, a.contactId));
    expect(ids).toHaveLength(2);
    expect(await db.select().from(s.contacts).where(eq(s.contacts.id, b.contactId))).toHaveLength(0);
  });
});

describe('quota enforcement', () => {
  it('hard-blocks workspace creation at the limit', async () => {
    const { orgId } = await seedTenant(db, { workspaces: { limit: 2, allowOverage: false } }); // already has 1
    await withQuota(orgId, 'workspaces', 1, (tx) => tx.insert(s.workspaces).values({ organizationId: orgId, name: 'W2', slug: `x-${Math.random()}` }));
    await expect(withQuota(orgId, 'workspaces', 1, async () => 'nope')).rejects.toBeInstanceOf(QuotaExceededError);
  });
  it('counts only platform usage; byok never consumes credits', async () => {
    const { orgId, workspaceId } = await seedTenant(db, { ai_credits: { limit: 10, allowOverage: false } });
    await db.insert(s.usageEvents).values([
      { organizationId: orgId, workspaceId, resource: 'ai_credits', quantity: 1000, fundingSource: 'byok' },
      { organizationId: orgId, workspaceId, resource: 'ai_credits', quantity: 8, fundingSource: 'platform' },
    ]);
    const q = await assertQuotaAvailable(orgId, 'ai_credits', 1);
    expect(q).toEqual({ allowed: true, warningThresholdReached: true, meteredOverage: false });
    expect((await assertQuotaAvailable(orgId, 'ai_credits', 3)).allowed).toBe(false);
  });
});

describe('row-level security policies', () => {
  it('hide other workspaces rows once app.workspace_id is set (FORCE RLS)', async () => {
    const t1 = await seedTenant(db), t2 = await seedTenant(db);
    await db.insert(s.contacts).values([{ workspaceId: t1.workspaceId, name: 'one' }, { workspaceId: t2.workspaceId, name: 'two' }]);
    await db.execute(sql`alter table contacts force row level security`);
    // owner-bypass is disabled by FORCE; a non-superuser role makes the policy bite
    await db.execute(sql`do $$ begin if not exists (select 1 from pg_roles where rolname = 'app_user') then create role app_user; end if; end $$`);
    await db.execute(sql`grant select on contacts to app_user`);
    const scoped = await db.transaction(async (tx: any) => {
      await tx.execute(sql`set local role app_user`);
      await tx.execute(sql`select set_config('app.workspace_id', ${t1.workspaceId}, true)`);
      return tx.select({ name: s.contacts.name }).from(s.contacts);
    });
    expect(scoped.map((r: any) => r.name)).toEqual(['one']);
    const unscoped = await db.transaction(async (tx: any) => {
      await tx.execute(sql`set local role app_user`);
      return tx.select({ name: s.contacts.name }).from(s.contacts);
    });
    expect(unscoped.length).toBeGreaterThanOrEqual(2); // unset setting = app-level filtering only
  });
});
