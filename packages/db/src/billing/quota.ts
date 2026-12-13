import { and, eq, sql } from 'drizzle-orm';
import { db, type DbTx } from '../client';
import { organizationMembers, organizations, subscriptions, usageEvents, workspaces } from '../schema';

export type QuotaResource = 'seats' | 'workspaces' | 'ai_credits' | 'whatsapp_messages' | 'storage_bytes';
export interface QuotaState {
  used: number;
  limit: number;
  allowOverage: boolean;
  warningThresholdPct?: number;
}
export interface QuotaResult { allowed: boolean; warningThresholdReached: boolean; meteredOverage: boolean }

const METERED: ReadonlySet<QuotaResource> = new Set(['whatsapp_messages', 'storage_bytes']);
export const WARNING_RATIO = 0.8;

export const DEFAULT_LIMITS: Record<QuotaResource, { limit: number; allowOverage: boolean }> = {
  seats: { limit: 3, allowOverage: false },
  workspaces: { limit: 1, allowOverage: false },
  ai_credits: { limit: 1000, allowOverage: false },
  whatsapp_messages: { limit: 1000, allowOverage: false },
  storage_bytes: { limit: 1_073_741_824, allowOverage: false },
};

/** Pure policy. Seats/workspaces/ai_credits hard-block; whatsapp/storage may overage if configured. */
export function evaluateQuotaPolicy(resource: QuotaResource, s: QuotaState, amount: number): QuotaResult {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError('requestedAmount must be a non-negative finite number');
  }
  const projected = s.used + amount;
  const warningPct = s.warningThresholdPct ?? WARNING_RATIO * 100;
  const warningThresholdReached = projected >= (s.limit * warningPct) / 100;
  if (projected <= s.limit) return { allowed: true, warningThresholdReached, meteredOverage: false };
  if (METERED.has(resource) && s.allowOverage) return { allowed: true, warningThresholdReached: true, meteredOverage: true };
  return { allowed: false, warningThresholdReached: true, meteredOverage: false };
}

async function currentUsage(tx: DbTx, orgId: string, resource: QuotaResource): Promise<number> {
  if (resource === 'seats') {
    const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(organizationMembers).where(eq(organizationMembers.organizationId, orgId));
    return r?.n ?? 0;
  }
  if (resource === 'workspaces') {
    const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(workspaces).where(eq(workspaces.organizationId, orgId));
    return r?.n ?? 0;
  }
  // Platform-funded usage (monthly for metered credits/messages, cumulative for storage_bytes); BYOK usage never counts against quota.
  const conditions = [
    eq(usageEvents.organizationId, orgId),
    eq(usageEvents.resource, resource),
    eq(usageEvents.fundingSource, 'platform'),
  ];
  if (resource !== 'storage_bytes') {
    conditions.push(sql`${usageEvents.createdAt} >= date_trunc('month', now())`);
  }
  const [r] = await tx
    .select({ n: sql<number>`coalesce(sum(${usageEvents.quantity}), 0)::float8` })
    .from(usageEvents)
    .where(and(...conditions));
  return r?.n ?? 0;
}

async function check(tx: DbTx, orgId: string, resource: QuotaResource, amount: number): Promise<QuotaResult> {
  // Row lock serializes concurrent allocations for the same org until tx ends.
  const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId)).for('update');
  if (!sub) {
    // Lock the parent organization row when no subscription row exists so DEFAULT_LIMITS checks still serialize.
    await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, orgId)).for('update');
  }
  const cfg = sub?.limits?.[resource] ?? DEFAULT_LIMITS[resource];
  const used = await currentUsage(tx, orgId, resource);
  return evaluateQuotaPolicy(resource, { used, limit: cfg.limit, allowOverage: cfg.allowOverage }, amount);
}

export class QuotaExceededError extends Error {
  constructor(public resource: QuotaResource) {
    super(`Quota exceeded for ${resource}`);
  }
}

/** Check only. Pass `tx` to keep the lock held through the caller's own insert; otherwise lock releases on return. */
export function assertQuotaAvailable(orgId: string, resource: QuotaResource, amount: number, tx?: DbTx): Promise<QuotaResult> {
  return tx ? check(tx, orgId, resource, amount) : db.transaction((t) => check(t, orgId, resource, amount));
}

/** Check + run `fn` atomically under the subscription row lock. Throws QuotaExceededError when blocked. */
export function withQuota<T>(orgId: string, resource: QuotaResource, amount: number, fn: (tx: DbTx, q: QuotaResult) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const q = await check(tx, orgId, resource, amount);
    if (!q.allowed) throw new QuotaExceededError(resource);
    return fn(tx, q);
  });
}

/** Current usage vs limit, for warnings/dashboards. */
export async function getQuotaState(orgId: string, resource: QuotaResource): Promise<QuotaState> {
  return db.transaction(async (tx) => {
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId));
    const cfg = sub?.limits?.[resource] ?? DEFAULT_LIMITS[resource];
    return { used: await currentUsage(tx, orgId, resource), limit: cfg.limit, allowOverage: cfg.allowOverage };
  });
}
