import { createHmac, timingSafeEqual } from 'node:crypto';

export type SubscriptionState = 'active' | 'past_due' | 'canceled' | 'restricted';

export function mapStripeStatusToSubscription(status: string): SubscriptionState {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
      return 'past_due'; // still usable; dunning in progress
    case 'canceled':
      return 'canceled';
    default: // unpaid, incomplete, incomplete_expired, paused
      return 'restricted';
  }
}

/** Stripe-Signature: t=timestamp,v1=hex. Rejects stale (>5 min) timestamps. */
export function verifyStripeSignature(raw: string, header: string, secret: string, now = Date.now()): boolean {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(now / 1000 - t) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return expected.length === parts.v1.length && timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}

export type PlanTier = 'free' | 'starter' | 'agency' | 'scale';
type Limits = Record<string, { limit: number; allowOverage: boolean }>;

export const PLANS: Record<PlanTier, { label: string; priceEnv: string; limits: Limits }> = {
  free: { label: 'Free', priceEnv: '', limits: lim(3, 1, 1000, 1000, 1, false) },
  starter: { label: 'Starter', priceEnv: 'STRIPE_PRICE_STARTER', limits: lim(5, 3, 10_000, 5000, 10, false) },
  agency: { label: 'Agency', priceEnv: 'STRIPE_PRICE_AGENCY', limits: lim(25, 15, 100_000, 50_000, 100, true) },
  scale: { label: 'Scale', priceEnv: 'STRIPE_PRICE_SCALE', limits: lim(100, 100, 1_000_000, 500_000, 1000, true) },
};

function lim(seats: number, workspaces: number, ai: number, wa: number, storageGb: number, overage: boolean): Limits {
  return {
    seats: { limit: seats, allowOverage: false },
    workspaces: { limit: workspaces, allowOverage: false },
    ai_credits: { limit: ai, allowOverage: false },
    whatsapp_messages: { limit: wa, allowOverage: overage },
    storage_bytes: { limit: storageGb * 1_073_741_824, allowOverage: overage },
  };
}

export const planFromPriceId = (priceId: string | undefined): PlanTier | null =>
  (Object.entries(PLANS) as [PlanTier, (typeof PLANS)[PlanTier]][]).find(([, p]) => p.priceEnv && priceId && process.env[p.priceEnv] === priceId)?.[0] ?? null;
