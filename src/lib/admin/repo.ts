/**
 * Database + storage steps of the admin area, behind a small interface so the admin logic can
 * be tested without a server.
 *
 * The real version uses the SIGNED-IN ADMIN's Supabase client (cookies), NOT the secret key.
 * So even if a role check in the code were missed, RLS and the storage policies still refuse
 * a non-admin.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, OrderStatus, Product } from '../../types/db';
import { getSalesByDay } from '../queries';
import { AdminError, type OrderStatusCount, type ProductWriteInput } from './types';
import { PRODUCT_IMAGE_BUCKET } from './validate';

export type ProductRow = Product;
export type LowStockRow = Pick<Product, 'id' | 'name' | 'slug' | 'stock' | 'is_active'>;

export interface AdminRepo {
  getProduct(id: string): Promise<ProductRow | null>;
  /** Throws AdminError slug_taken / invalid_input (bad category) / forbidden. */
  insertProduct(input: ProductWriteInput): Promise<ProductRow>;
  /**
   * Updates only if the row still has `expectedUpdatedAt` (when given).
   * Returns null when the product is gone or was changed by someone else.
   */
  updateProduct(
    id: string,
    patch: Partial<ProductWriteInput> & { images?: string[] },
    expectedUpdatedAt?: string,
  ): Promise<ProductRow | null>;
  /** True if any order has this product (order history must keep working). */
  productHasOrders(id: string): Promise<boolean>;
  deleteProduct(id: string): Promise<boolean>;

  uploadImage(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  removeImages(paths: string[]): Promise<void>;
  publicImageUrl(path: string): string;
  /** Base URL of the Supabase project, used to recognise our own image URLs. */
  storageBaseUrl(): string;

  /** 'ok', or 'conflict' when the order is no longer in status `from` (or does not exist). */
  setOrderStatus(id: string, from: OrderStatus, to: OrderStatus): Promise<'ok' | 'conflict'>;

  salesByDay(days: number): Promise<{ day: string; orders: number; revenueCents: number }[]>;
  orderCounts(): Promise<OrderStatusCount[]>;
  lowStock(threshold: number, limit: number): Promise<LowStockRow[]>;
}

const PRODUCT_COLUMNS =
  'id, slug, name, brand, description, specs, price_cents, compare_at_cents, stock, category_id, images, is_active, is_featured, created_at, updated_at';

type PgError = { code?: string; message?: string; details?: string | null };

/** Postgres / PostgREST errors from product writes → friendly AdminErrors. */
export function productErrorFromDb(error: PgError): AdminError {
  const text = `${error.message ?? ''} ${error.details ?? ''}`;
  switch (error.code) {
    case '23505':
      return new AdminError('slug_taken', 'Another product already uses this URL name (slug).', { slug: 'Already used by another product.' }, error);
    case '23503':
      return new AdminError('invalid_input', 'That category does not exist.', { categoryId: 'Choose a category from the list.' }, error);
    case '23514':
      if (text.includes('compare_at')) return new AdminError('invalid_input', 'Please fix the highlighted fields.', { compareAt: 'The "was" price must be higher than the price.' }, error);
      return new AdminError('invalid_input', 'Some values are not allowed.', undefined, error);
    case '42501':
      return new AdminError('forbidden', 'You do not have access to the admin area.', undefined, error);
    default:
      return new AdminError('server_error', 'Could not save the product. Please try again.', undefined, error);
  }
}

function toProduct(row: Record<string, unknown>): ProductRow {
  const specs: Record<string, string> = {};
  const raw = row.specs;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v !== null && v !== undefined) specs[k] = String(v);
  }
  return { ...(row as unknown as ProductRow), specs };
}

export function supabaseAdminRepo(db: SupabaseClient<Database>, supabaseUrl: string): AdminRepo {
  const bucket = () => db.storage.from(PRODUCT_IMAGE_BUCKET);

  return {
    async getProduct(id) {
      const { data, error } = await db.from('products').select(PRODUCT_COLUMNS).eq('id', id).maybeSingle();
      if (error) throw new AdminError('server_error', 'Could not load the product.', undefined, error);
      return data ? toProduct(data) : null;
    },

    async insertProduct(input) {
      const { data, error } = await db.from('products').insert(input).select(PRODUCT_COLUMNS).single();
      if (error) throw productErrorFromDb(error);
      return toProduct(data);
    },

    async updateProduct(id, patch, expectedUpdatedAt) {
      let query = db.from('products').update(patch).eq('id', id);
      if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt);
      const { data, error } = await query.select(PRODUCT_COLUMNS);
      if (error) throw productErrorFromDb(error);
      return data.length > 0 ? toProduct(data[0]) : null;
    },

    async productHasOrders(id) {
      const { count, error } = await db
        .from('order_items')
        .select('id', { count: 'exact', head: true })
        .eq('product_id', id);
      if (error) throw new AdminError('server_error', 'Could not check orders for this product.', undefined, error);
      return (count ?? 0) > 0;
    },

    async deleteProduct(id) {
      const { data, error } = await db.from('products').delete().eq('id', id).select('id');
      if (error) throw productErrorFromDb(error);
      return data.length > 0;
    },

    async uploadImage(path, bytes, contentType) {
      const { error } = await bucket().upload(path, bytes, { contentType, upsert: false, cacheControl: '31536000' });
      if (error) {
        const status = Number((error as { statusCode?: string | number }).statusCode ?? 0);
        if (status === 403 || /row-level security|unauthorized/i.test(error.message)) {
          throw new AdminError('forbidden', 'You do not have access to upload images.', undefined, error);
        }
        if (status === 413 || /size/i.test(error.message)) {
          throw new AdminError('invalid_image', 'Image is too big (max 2 MB).', undefined, error);
        }
        throw new AdminError('server_error', 'Could not upload the image. Please try again.', undefined, error);
      }
    },

    async removeImages(paths) {
      if (paths.length === 0) return;
      const { error } = await bucket().remove(paths);
      if (error) throw new AdminError('server_error', 'Could not delete the image file.', undefined, error);
    },

    publicImageUrl(path) {
      return bucket().getPublicUrl(path).data.publicUrl;
    },

    storageBaseUrl() {
      return supabaseUrl;
    },

    async setOrderStatus(id, from, to) {
      const { data, error } = await db
        .from('orders')
        .update({ status: to })
        .eq('id', id)
        .eq('status', from) // nothing changes if someone else moved it first
        .select('id');
      if (error) {
        if (error.code === 'P0003') throw new AdminError('invalid_status', `Cannot change an order from ${from} to ${to}.`, undefined, error);
        if (error.code === '42501') throw new AdminError('forbidden', 'You do not have access to the admin area.', undefined, error);
        throw new AdminError('server_error', 'Could not update the order. Please try again.', undefined, error);
      }
      return data.length > 0 ? 'ok' : 'conflict';
    },

    async salesByDay(days) {
      try {
        return await getSalesByDay(db, days);
      } catch (e) {
        throw new AdminError('server_error', 'Could not load sales.', undefined, e);
      }
    },

    async orderCounts() {
      const { data, error } = await db.rpc('admin_order_counts');
      if (error) throw new AdminError('server_error', 'Could not load order counts.', undefined, error);
      return data.map((r) => ({ status: r.status, orders: Number(r.orders), stockIssues: Number(r.stock_issues) }));
    },

    async lowStock(threshold, limit) {
      const { data, error } = await db
        .from('products')
        .select('id, name, slug, stock, is_active')
        .lte('stock', threshold)
        .order('stock', { ascending: true })
        .order('name', { ascending: true })
        .limit(limit);
      if (error) throw new AdminError('server_error', 'Could not load low-stock products.', undefined, error);
      return data;
    },
  };
}
