/**
 * Stripe webhook logic (M4). The route in src/app/api/stripe/webhook/route.ts passes the RAW body here.
 *
 * Events handled:
 *   checkout.session.completed              paid now (cards)                → mark_order_paid()
 *   checkout.session.async_payment_succeeded paid later (some wallets/banks) → mark_order_paid()
 *   checkout.session.expired                 customer never paid             → order cancelled
 *   checkout.session.async_payment_failed    delayed payment failed          → order cancelled
 *
 * Rules:
 *   - Signature is checked first; a bad one gets 400 and nothing else runs.
 *   - Safe to receive the same event many times (Stripe retries): mark_order_paid() is idempotent.
 *   - Amount and currency must match the order in the DB, or the order is NOT marked paid.
 *   - Database errors answer 500 so Stripe retries later. Everything else answers 200.
 */
import type Stripe from 'stripe';
import type { Json } from '../types/db';
import { CURRENCY } from './checkout';
import type { OrdersRepo } from './orders-repo';

export type WebhookDeps = {
  repo: OrdersRepo;
  webhooks: Pick<Stripe['webhooks'], 'constructEvent'>;
  secret: string;
  log?: (msg: string, detail?: unknown) => void;
};

export type WebhookOutcome =
  | 'marked_paid'
  | 'already_processed'
  | 'waiting_for_async_payment'
  | 'cancelled'
  | 'not_pending'
  | 'paid_but_cancelled'
  | 'amount_mismatch'
  | 'session_mismatch'
  | 'not_paid'
  | 'unknown_order'
  | 'no_order_id'
  | 'livemode_ignored'
  | 'ignored';

export type WebhookResult = { status: number; body: { received: boolean; outcome?: WebhookOutcome; error?: string } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleStripeWebhook(
  rawBody: string,
  signature: string | null,
  deps: WebhookDeps,
): Promise<WebhookResult> {
  const log = deps.log ?? defaultLog;
  if (!signature) return { status: 400, body: { received: false, error: 'Missing Stripe-Signature header' } };

  let event: Stripe.Event;
  try {
    event = deps.webhooks.constructEvent(rawBody, signature, deps.secret);
  } catch {
    return { status: 400, body: { received: false, error: 'Invalid signature' } };
  }

  try {
    const outcome = await handleEvent(event, { ...deps, log });
    return { status: 200, body: { received: true, outcome } };
  } catch (err) {
    log(`failed on ${event.type} ${event.id}; Stripe will retry`, err);
    return { status: 500, body: { received: false, error: 'Temporary error, please retry' } };
  }
}

export async function handleEvent(event: Stripe.Event, deps: WebhookDeps): Promise<WebhookOutcome> {
  const log = deps.log ?? defaultLog;
  if (event.livemode) {
    log(`live-mode event ${event.id} ignored (demo shop is test mode only)`);
    return 'livemode_ignored';
  }
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      if (session.payment_status === 'unpaid') return 'waiting_for_async_payment';
      return settlePaid(session, deps, log);
    }
    case 'checkout.session.async_payment_succeeded':
      return settlePaid(event.data.object, deps, log);
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed':
      return cancelOrder(event.data.object, deps);
    default:
      return 'ignored';
  }
}

function orderIdOf(session: Stripe.Checkout.Session): string | null {
  const id = session.metadata?.order_id ?? session.client_reference_id;
  return id && UUID.test(id) ? id : null;
}

async function settlePaid(
  session: Stripe.Checkout.Session,
  deps: WebhookDeps,
  log: (msg: string, detail?: unknown) => void,
): Promise<WebhookOutcome> {
  const orderId = orderIdOf(session);
  if (!orderId) return 'no_order_id'; // e.g. `stripe trigger` test events not made by this shop
  if (session.payment_status !== 'paid') return 'not_paid';

  const order = await deps.repo.getOrder(orderId);
  if (!order) {
    log(`session ${session.id} points to unknown order ${orderId}`);
    return 'unknown_order';
  }
  if (order.stripe_session_id && order.stripe_session_id !== session.id) {
    log(`session ${session.id} does not match order ${orderId} (${order.stripe_session_id})`);
    return 'session_mismatch';
  }
  if (order.status === 'cancelled') {
    log(`ADMIN: order ${orderId} was cancelled but session ${session.id} was paid. Refund it in the Stripe dashboard.`);
    return 'paid_but_cancelled';
  }
  if (order.status !== 'pending') return 'already_processed';
  if (session.currency !== CURRENCY || session.amount_total !== order.total_cents) {
    log(
      `amount mismatch on order ${orderId}: Stripe ${session.amount_total} ${session.currency}, DB ${order.total_cents} ${CURRENCY}. Not marked paid.`,
    );
    return 'amount_mismatch';
  }

  const address = shippingAddressOf(session);
  if (address) await deps.repo.saveShippingAddress(orderId, address);

  const paymentIntent =
    typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent?.id ?? null);
  const changed = await deps.repo.markPaid(orderId, session.id, paymentIntent);
  return changed ? 'marked_paid' : 'already_processed';
}

async function cancelOrder(session: Stripe.Checkout.Session, deps: WebhookDeps): Promise<WebhookOutcome> {
  const orderId = orderIdOf(session);
  if (!orderId) return 'no_order_id';
  return (await deps.repo.cancelPending(orderId)) ? 'cancelled' : 'not_pending';
}

/** Address typed on the Stripe page, as saved in orders.shipping_address. */
export function shippingAddressOf(session: Stripe.Checkout.Session): Json | null {
  const details = session.collected_information?.shipping_details;
  if (!details?.address) return null;
  const a = details.address;
  return {
    name: details.name ?? null,
    phone: session.customer_details?.phone ?? null,
    line1: a.line1 ?? null,
    line2: a.line2 ?? null,
    city: a.city ?? null,
    state: a.state ?? null,
    postal_code: a.postal_code ?? null,
    country: a.country ?? null,
  };
}

function defaultLog(msg: string, detail?: unknown) {
  console.error(`[stripe-webhook] ${msg}`, detail ?? '');
}
