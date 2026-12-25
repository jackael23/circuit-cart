/**
 * Database steps of checkout, behind a small interface so the checkout and webhook logic can be
 * tested without a server. The real version uses the Supabase SECRET (service role) client.
 *
 * The heavy lifting is in SQL (supabase/migrations/..._init.sql):
 *   create_pending_order()  prices + stock from the DB, never from the browser
 *   mark_order_paid()       idempotent; lowers stock; flags stock_issue if it ran out
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CartLine, Database, Json, OrderWithItems } from '../types/db';

export type CheckoutErrorCode = 'empty_cart' | 'invalid_cart' | 'unavailable' | 'out_of_stock' | 'server_error';

export class CheckoutError extends Error {
  constructor(
    readonly code: CheckoutErrorCode,
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'CheckoutError';
  }
}

export interface OrdersRepo {
  /** Current price of each active product (centavos), keyed by product id. Missing = not for sale. */
  getPrices(productIds: string[]): Promise<Map<string, number>>;
  /** Runs create_pending_order(). Throws CheckoutError with a friendly code. */
  createPendingOrder(userId: string, lines: CartLine[], shippingCents: number): Promise<string>;
  getOrder(orderId: string): Promise<OrderWithItems | null>;
  /** Saves the Stripe session id on a pending order (used by the success page). */
  attachSession(orderId: string, sessionId: string): Promise<void>;
  /** Runs mark_order_paid(). True when this call changed the order (false = already done). */
  markPaid(orderId: string, sessionId: string, paymentIntentId: string | null): Promise<boolean>;
  /** pending → cancelled. Does nothing if the order is already paid. True when it changed. */
  cancelPending(orderId: string): Promise<boolean>;
  /** Saves the address typed in Stripe Checkout, only if none is saved yet. */
  saveShippingAddress(orderId: string, address: Json): Promise<void>;
}

/** Postgres error codes raised by create_pending_order() → friendly codes. */
export function checkoutErrorFromDb(error: { code?: string; message?: string }): CheckoutError {
  const msg = error.message ?? '';
  switch (error.code) {
    case 'P0002':
      return new CheckoutError('out_of_stock', msg.replace(/^not enough stock for /, 'Not enough stock for '), error);
    case 'P0001':
      return new CheckoutError('unavailable', 'An item in your cart is no longer available.', error);
    case '22023':
      return msg.includes('empty')
        ? new CheckoutError('empty_cart', 'Your cart is empty.', error)
        : new CheckoutError('invalid_cart', 'Please check the quantities in your cart.', error);
    default:
      return new CheckoutError('server_error', 'Checkout failed. Please try again.', error);
  }
}

export function supabaseOrdersRepo(admin: SupabaseClient<Database>): OrdersRepo {
  return {
    async getPrices(productIds) {
      const { data, error } = await admin
        .from('products')
        .select('id, price_cents')
        .in('id', productIds)
        .eq('is_active', true);
      if (error) throw new CheckoutError('server_error', 'Could not load prices', error);
      return new Map(data.map((p) => [p.id, p.price_cents]));
    },

    async createPendingOrder(userId, lines, shippingCents) {
      const { data, error } = await admin.rpc('create_pending_order', {
        p_user_id: userId,
        p_items: lines.map((l) => ({ product_id: l.productId, qty: l.qty })),
        p_shipping_cents: shippingCents,
      });
      if (error) throw checkoutErrorFromDb(error);
      return data;
    },

    async getOrder(orderId) {
      const { data, error } = await admin
        .from('orders')
        .select('*, items:order_items(*)')
        .eq('id', orderId)
        .maybeSingle();
      if (error) throw new CheckoutError('server_error', 'Could not load order', error);
      return data as OrderWithItems | null;
    },

    async attachSession(orderId, sessionId) {
      const { error } = await admin
        .from('orders')
        .update({ stripe_session_id: sessionId })
        .eq('id', orderId)
        .eq('status', 'pending');
      if (error) throw new CheckoutError('server_error', 'Could not save session', error);
    },

    async markPaid(orderId, sessionId, paymentIntentId) {
      const { data, error } = await admin.rpc('mark_order_paid', {
        p_order_id: orderId,
        p_session_id: sessionId,
        p_payment_intent: paymentIntentId,
      });
      if (error) throw new CheckoutError('server_error', 'Could not mark order paid', error);
      return data === true;
    },

    async cancelPending(orderId) {
      const { data, error } = await admin
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('id', orderId)
        .eq('status', 'pending')
        .select('id');
      if (error) throw new CheckoutError('server_error', 'Could not cancel order', error);
      return data.length > 0;
    },

    async saveShippingAddress(orderId, address) {
      const { error } = await admin
        .from('orders')
        .update({ shipping_address: address })
        .eq('id', orderId)
        .is('shipping_address', null);
      if (error) throw new CheckoutError('server_error', 'Could not save address', error);
    },
  };
}
