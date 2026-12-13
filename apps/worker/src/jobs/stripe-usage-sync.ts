import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { DEFAULT_LIMITS, db, subscriptions, usageEvents } from '@engage/db';

const METERED = ['whatsapp_messages', 'storage_bytes'] as const;
const UNIT: Record<string, number> = { whatsapp_messages: 1, storage_bytes: 1_048_576 }; // storage billed per MiB
const METER_ENV: Record<string, string> = { whatsapp_messages: 'STRIPE_METER_WHATSAPP', storage_bytes: 'STRIPE_METER_STORAGE' };

/** Overage units not yet reported to Stripe (meter events are additive deltas). Pure. */
export function overageDelta(used: number, limit: number, reportedUnits: number, unit = 1): number {
  const total = Math.ceil(Math.max(0, used - limit) / unit);
  return Math.max(0, total - reportedUnits);
}

export async function syncStripeUsage(now = new Date()): Promise<number> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return 0;
  const period = now.toISOString().slice(0, 7);
  const subs = await db.select().from(subscriptions).where(and(isNotNull(subscriptions.stripeCustomerId), eq(subscriptions.status, 'active')));
  let sent = 0;
  for (const sub of subs) {
    for (const resource of METERED) {
      const cfg = sub.limits[resource] ?? DEFAULT_LIMITS[resource];
      const eventName = process.env[METER_ENV[resource]!];
      if (!cfg.allowOverage || !eventName) continue;
      const [u] = await db.select({ n: sql<number>`coalesce(sum(${usageEvents.quantity}), 0)::float8` }).from(usageEvents).where(and(
        eq(usageEvents.organizationId, sub.organizationId), eq(usageEvents.resource, resource), eq(usageEvents.fundingSource, 'platform'),
        sql`${usageEvents.createdAt} >= date_trunc('month', now())`));
      const prev = sub.reportedOverage[resource];
      const reported = prev?.period === period ? prev.units : 0;
      const delta = overageDelta(u?.n ?? 0, cfg.limit, reported, UNIT[resource]);
      if (!delta) continue;
      const newTotal = reported + delta;
      const res = await fetch('https://api.stripe.com/v1/billing/meter_events', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          event_name: eventName,
          identifier: `${sub.organizationId}:${resource}:${period}:${newTotal}`, // idempotent on retry
          'payload[stripe_customer_id]': sub.stripeCustomerId!,
          'payload[value]': String(delta),
        }),
      });
      if (!res.ok) { console.error('stripe meter event failed', res.status); continue; }
      await db.update(subscriptions).set({ reportedOverage: { ...sub.reportedOverage, [resource]: { period, units: newTotal } } }).where(eq(subscriptions.id, sub.id));
      sent++;
    }
  }
  return sent;
}
