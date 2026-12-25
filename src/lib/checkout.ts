/**
 * Checkout logic (M4). Called by the server action in src/app/actions/checkout.ts.
 *
 *   browser cart lines ─▶ check input ─▶ create_pending_order() (prices from DB)
 *                      ─▶ Stripe Checkout Session (test mode) ─▶ { url } ─▶ browser goes to Stripe
 *   Stripe ─▶ /api/stripe/webhook ─▶ mark_order_paid()  (see stripe-webhook.ts)
 *
 * Kept free of Next.js and of real keys so it can be tested with fakes.
 */
import type Stripe from 'stripe';
import type { CartLine, OrderWithItems } from '../types/db';
import { CheckoutError, type CheckoutErrorCode, type OrdersRepo } from './orders-repo';

export const CURRENCY = 'php';
/** Flat shipping inside PH, free from ₱3,000. Change here only. */
export const SHIPPING_FEE_CENTS = 15_000;
export const FREE_SHIPPING_MIN_CENTS = 300_000;
/** Stripe allows 30 minutes to 24 hours. Short, so unpaid orders are cancelled soon (checkout.session.expired). */
export const SESSION_MINUTES = 31;

const MAX_LINES = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CheckoutResult =
  | { ok: true; url: string; orderId: string }
  | { ok: false; code: CheckoutErrorCode | 'login_required'; message: string };

export type CheckoutUser = { id: string; email?: string | null };

/** The one Stripe call checkout needs; the real client fits this shape. */
export interface CheckoutSessionsApi {
  create(
    params: Stripe.Checkout.SessionCreateParams,
    options?: Stripe.RequestOptions,
  ): Promise<{ id: string; url: string | null }>;
}

export type CheckoutDeps = {
  repo: OrdersRepo;
  sessions: CheckoutSessionsApi;
  siteUrl: string;
  now?: () => Date;
  log?: (msg: string, err?: unknown) => void;
};

export function shippingCentsFor(subtotalCents: number): number {
  return subtotalCents >= FREE_SHIPPING_MIN_CENTS ? 0 : SHIPPING_FEE_CENTS;
}

/**
 * Cart lines from the browser are untrusted: check shape, merge duplicates, cap quantities.
 * Prices are NOT taken from here.
 */
export function parseCartLines(input: unknown): CartLine[] {
  if (!Array.isArray(input) || input.length === 0) throw new CheckoutError('empty_cart', 'Your cart is empty.');
  if (input.length > MAX_LINES) throw new CheckoutError('invalid_cart', 'Too many items in the cart.');
  const merged = new Map<string, number>();
  for (const raw of input) {
    const line = raw as Partial<CartLine> | null;
    const id = typeof line?.productId === 'string' ? line.productId.toLowerCase() : '';
    const qty = line?.qty;
    if (!UUID.test(id) || typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > 99) {
      throw new CheckoutError('invalid_cart', 'Please check the quantities in your cart.');
    }
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }
  const lines = [...merged].map(([productId, qty]) => ({ productId, qty }));
  if (lines.some((l) => l.qty > 99)) throw new CheckoutError('invalid_cart', 'Max 99 of one item per order.');
  return lines;
}

/** Stripe Checkout Session parameters, built from the ORDER in the database (snapshot prices). */
export function buildSessionParams(
  order: OrderWithItems,
  opts: { siteUrl: string; email?: string | null; now: Date },
): Stripe.Checkout.SessionCreateParams {
  return {
    mode: 'payment',
    client_reference_id: order.id,
    metadata: { order_id: order.id },
    payment_intent_data: { metadata: { order_id: order.id } },
    ...(opts.email ? { customer_email: opts.email } : {}),
    line_items: order.items.map((item) => ({
      quantity: item.qty,
      price_data: {
        currency: CURRENCY,
        unit_amount: item.unit_price_cents,
        product_data: { name: item.product_name.slice(0, 250) },
      },
    })),
    shipping_address_collection: { allowed_countries: ['PH'] },
    shipping_options: [
      {
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: order.shipping_cents === 0 ? 'Free shipping' : 'Standard shipping',
          fixed_amount: { amount: order.shipping_cents, currency: CURRENCY },
          delivery_estimate: {
            minimum: { unit: 'business_day', value: 3 },
            maximum: { unit: 'business_day', value: 7 },
          },
        },
      },
    ],
    success_url: `${opts.siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${opts.siteUrl}/cart?checkout=cancelled`,
    expires_at: Math.floor(opts.now.getTime() / 1000) + SESSION_MINUTES * 60,
  };
}

export async function startCheckoutCore(
  deps: CheckoutDeps,
  user: CheckoutUser | null,
  rawLines: unknown,
): Promise<CheckoutResult> {
  const log = deps.log ?? ((msg, err) => console.error(`[checkout] ${msg}`, err ?? ''));
  if (!user) return { ok: false, code: 'login_required', message: 'Please log in to check out.' };

  let orderId: string | undefined;
  try {
    const lines = parseCartLines(rawLines);

    // Early, friendly check + shipping estimate. create_pending_order() checks again inside the DB.
    const prices = await deps.repo.getPrices(lines.map((l) => l.productId));
    if (lines.some((l) => !prices.has(l.productId))) {
      throw new CheckoutError('unavailable', 'An item in your cart is no longer available.');
    }
    const estimate = lines.reduce((sum, l) => sum + prices.get(l.productId)! * l.qty, 0);

    orderId = await deps.repo.createPendingOrder(user.id, lines, shippingCentsFor(estimate));
    const order = await deps.repo.getOrder(orderId);
    if (!order || order.items.length === 0) throw new CheckoutError('server_error', 'Order was not saved.');

    let session: { id: string; url: string | null };
    try {
      session = await deps.sessions.create(
        buildSessionParams(order, { siteUrl: deps.siteUrl, email: user.email, now: (deps.now ?? (() => new Date()))() }),
        { idempotencyKey: `checkout_${order.id}` },
      );
    } catch (err) {
      log('Stripe session failed', err);
      await deps.repo.cancelPending(order.id).catch((e) => log('cancel after Stripe failure failed', e));
      return { ok: false, code: 'server_error', message: 'Payment page could not be opened. Please try again.' };
    }
    if (!session.url) throw new CheckoutError('server_error', 'Stripe returned no checkout URL.');

    // Lets the success page find the order. If this fails the webhook still works (it uses metadata).
    await deps.repo.attachSession(order.id, session.id).catch((e) => log('attachSession failed', e));

    return { ok: true, url: session.url, orderId: order.id };
  } catch (err) {
    // An order created before the failure must not stay "pending" forever.
    if (orderId) await deps.repo.cancelPending(orderId).catch((e) => log('cancel after error failed', e));
    if (err instanceof CheckoutError) {
      if (err.code === 'server_error') log(err.message, err.cause);
      return { ok: false, code: err.code, message: err.message };
    }
    log('unexpected error', err);
    return { ok: false, code: 'server_error', message: 'Checkout failed. Please try again.' };
  }
}
