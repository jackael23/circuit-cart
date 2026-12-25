/**
 * Database steps of the cart, behind a small interface so the logic can be tested without a server.
 *
 * The real version uses the SIGNED-IN user's Supabase client (cookies), never the secret key.
 * RLS ("cart: own rows") makes sure a user only touches their own cart.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CartLine, CartMergeResult, CartProduct, Database } from '../../types/db';
import { CartError } from './types';

export type StoredCartLine = {
  productId: string;
  qty: number;
  /** null when the product was deleted or is hidden (RLS hides inactive products). */
  product: (CartProduct & { is_active: boolean }) | null;
};

export type MergedLine = { productId: string; qty: number; result: CartMergeResult };

export interface CartRepo {
  listLines(userId: string): Promise<StoredCartLine[]>;
  /** Returns the qty now in the cart (capped to stock and 99). */
  addItem(productId: string, qty: number): Promise<number>;
  /** Returns the qty saved (may be lower than asked); 0 = removed. */
  setQty(productId: string, qty: number): Promise<number>;
  removeItem(userId: string, productId: string): Promise<void>;
  clear(userId: string): Promise<void>;
  mergeGuest(lines: CartLine[]): Promise<MergedLine[]>;
}

type PgError = { code?: string; message?: string };

/** Postgres / PostgREST errors from the cart functions → friendly CartErrors. */
export function cartErrorFromDb(error: PgError): CartError {
  switch (error.code) {
    case '42501':
      return new CartError('login_required', 'Please log in again.', error);
    case '22023':
    case '22P02':
    case '23514':
      return new CartError('invalid_input', 'Please check the quantity.', error);
    case 'P0001':
    case '23503':
      return new CartError('unavailable', 'This item is no longer available.', error);
    case 'P0002':
      return new CartError('out_of_stock', 'Sorry, this item is out of stock.', error);
    case 'P0004':
      return new CartError('cart_full', 'Your cart is full (50 different items max).', error);
    case 'P0005':
      return new CartError('not_found', 'This item is no longer in your cart. Refresh the page.', error);
    default:
      return new CartError('server_error', 'Could not update your cart. Please try again.', error);
  }
}

const LINE_COLUMNS =
  'product_id, qty, added_at, product:products(id, slug, name, brand, price_cents, compare_at_cents, stock, images, is_active)';

export function supabaseCartRepo(db: SupabaseClient<Database>): CartRepo {
  return {
    async listLines(userId) {
      const { data, error } = await db
        .from('cart_items')
        .select(LINE_COLUMNS)
        .eq('user_id', userId)
        .order('added_at', { ascending: true })
        .order('product_id');
      if (error) throw cartErrorFromDb(error);
      return (data ?? []).map((row) => ({
        productId: row.product_id,
        qty: row.qty,
        product: (row.product as StoredCartLine['product']) ?? null,
      }));
    },
    async addItem(productId, qty) {
      const { data, error } = await db.rpc('cart_add_item', { p_product_id: productId, p_qty: qty });
      if (error) throw cartErrorFromDb(error);
      return Number(data);
    },
    async setQty(productId, qty) {
      const { data, error } = await db.rpc('cart_set_qty', { p_product_id: productId, p_qty: qty });
      if (error) throw cartErrorFromDb(error);
      return Number(data);
    },
    async removeItem(userId, productId) {
      const { error } = await db.from('cart_items').delete().eq('user_id', userId).eq('product_id', productId);
      if (error) throw cartErrorFromDb(error);
    },
    async clear(userId) {
      const { error } = await db.from('cart_items').delete().eq('user_id', userId);
      if (error) throw cartErrorFromDb(error);
    },
    async mergeGuest(lines) {
      const items = lines.map((l) => ({ product_id: l.productId, qty: l.qty }));
      const { data, error } = await db.rpc('cart_merge_guest', { p_items: items });
      if (error) throw cartErrorFromDb(error);
      return (data ?? []).map((r) => ({ productId: r.product_id, qty: Number(r.qty), result: r.result }));
    },
  };
}
