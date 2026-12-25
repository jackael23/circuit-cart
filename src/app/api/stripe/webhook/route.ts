/**
 * POST /api/stripe/webhook — Stripe sends payment events here.
 *
 * Local test (Mira, laptop):  stripe listen --forward-to localhost:3000/api/stripe/webhook
 *   → copy the printed whsec_... into STRIPE_WEBHOOK_SECRET in .env.local
 * Vercel: Stripe Dashboard (test mode) → Developers → Webhooks → add endpoint
 *   https://<site>/api/stripe/webhook with the 4 checkout.session.* events listed in stripe-webhook.ts.
 */
import { handleStripeWebhook } from '../../../../lib/stripe-webhook';
import { supabaseOrdersRepo } from '../../../../lib/orders-repo';
import { createAdminClient } from '../../../../lib/supabase/admin';
import { getStripe } from '../../../../lib/stripe';
import { stripeWebhookSecret } from '../../../../lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  // Raw text, NOT req.json(): the signature is computed over the exact bytes Stripe sent.
  const rawBody = await req.text();
  const result = await handleStripeWebhook(rawBody, req.headers.get('stripe-signature'), {
    repo: supabaseOrdersRepo(createAdminClient()),
    webhooks: getStripe().webhooks,
    secret: stripeWebhookSecret(),
  });
  return Response.json(result.body, { status: result.status });
}
