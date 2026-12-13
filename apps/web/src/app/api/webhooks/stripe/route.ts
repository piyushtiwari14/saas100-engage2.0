import { eq } from 'drizzle-orm';
import { db, subscriptions } from '@engage/db';
import { mapStripeStatusToSubscription, PLANS, planFromPriceId, verifyStripeSignature } from '@/lib/stripe';
import { handle, HttpError, json } from '@/lib/http';

export { mapStripeStatusToSubscription } from '@/lib/stripe';
export const runtime = 'nodejs';

export const POST = handle(async (req: Request) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, 'Stripe not configured');
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get('stripe-signature') ?? '', secret)) throw new HttpError(400, 'Invalid signature');
  const event = JSON.parse(raw) as { type: string; data: { object: any } };
  const o = event.data.object;

  if (event.type === 'checkout.session.completed' && o.client_reference_id) {
    // Link the org to its Stripe customer/subscription.
    await db.update(subscriptions).set({ stripeCustomerId: o.customer, stripeSubscriptionId: o.subscription ?? null }).where(eq(subscriptions.organizationId, o.client_reference_id));
  } else if (event.type.startsWith('customer.subscription.')) {
    const deleted = event.type.endsWith('.deleted');
    const state = deleted ? 'restricted' : mapStripeStatusToSubscription(o.status);
    const tier = planFromPriceId(o.items?.data?.[0]?.price?.id);
    await db.update(subscriptions).set({
      stripeSubscriptionId: o.id,
      status: state,
      ...(tier && !deleted ? { planTier: tier, limits: PLANS[tier].limits } : {}),
      ...(deleted ? { planTier: 'free', limits: PLANS.free.limits } : {}),
      currentPeriodEnd: o.current_period_end ? new Date(o.current_period_end * 1000) : null,
    }).where(eq(subscriptions.stripeCustomerId, o.customer));
  }
  return json({ received: true });
});
