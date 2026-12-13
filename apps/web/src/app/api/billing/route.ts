import { and, eq, sql } from 'drizzle-orm';
import { db, organizationMembers, subscriptions, usageEvents, workspaces, DEFAULT_LIMITS } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { handle, json } from '@/lib/http';
import { PLANS, type PlanTier } from '@/lib/stripe';

export const GET = handle(async () => {
  const { orgId } = await workspaceContext('manage_workspace', 'ws_admin');
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId));
  const tier = (sub?.planTier ?? 'free') as PlanTier;
  const limits = { ...DEFAULT_LIMITS, ...(sub?.limits ?? PLANS[tier]?.limits ?? {}) };
  const [seats] = await db.select({ n: sql<number>`count(*)::int` }).from(organizationMembers).where(eq(organizationMembers.organizationId, orgId));
  const [ws] = await db.select({ n: sql<number>`count(*)::int` }).from(workspaces).where(eq(workspaces.organizationId, orgId));
  const usage = await db.select({ resource: usageEvents.resource, fundingSource: usageEvents.fundingSource, total: sql<number>`sum(${usageEvents.quantity})::float8` })
    .from(usageEvents)
    .where(and(eq(usageEvents.organizationId, orgId), sql`${usageEvents.createdAt} >= date_trunc('month', now())`))
    .groupBy(usageEvents.resource, usageEvents.fundingSource);
  const used = (r: string) => usage.filter((u) => u.resource === r && u.fundingSource === 'platform').reduce((a, u) => a + u.total, 0);
  return json({
    plan: { tier, label: PLANS[tier]?.label ?? tier, status: sub?.status ?? 'active', hasStripe: !!sub?.stripeCustomerId },
    meters: Object.entries(limits).map(([resource, l]) => ({
      resource, limit: l.limit, allowOverage: l.allowOverage,
      used: resource === 'seats' ? seats?.n ?? 0 : resource === 'workspaces' ? ws?.n ?? 0 : used(resource),
    })),
    byokUsage: usage.filter((u) => u.fundingSource === 'byok'), // tracked separately; never counts against quotas
    plans: Object.entries(PLANS).filter(([k]) => k !== 'free').map(([k, p]) => ({ tier: k, label: p.label })),
  });
});
