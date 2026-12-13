import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';
import { PLANS, type PlanTier } from '@/lib/stripe';

/** Creates a Stripe Checkout session via the REST API (no SDK needed). */
export const POST = handle(async (req: Request) => {
  const { orgId } = await workspaceContext('manage_workspace', 'ws_admin');
  const { tier } = await body<{ tier?: PlanTier }>(req);
  const plan = tier && PLANS[tier];
  const price = plan && plan.priceEnv ? process.env[plan.priceEnv] : undefined;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !price) throw new HttpError(503, 'Billing is not configured for this plan');
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ mode: 'subscription', 'line_items[0][price]': price, 'line_items[0][quantity]': '1', client_reference_id: orgId, success_url: `${origin}/settings/billing?ok=1`, cancel_url: `${origin}/settings/billing` }),
  });
  if (!res.ok) throw new HttpError(502, 'Stripe error');
  return json({ url: ((await res.json()) as { url: string }).url });
});
