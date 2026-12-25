/**
 * Catalog and account queries: the "contract" between the database (Jarvis) and the UI (Mira).
 *
 * Every function takes a Supabase client as the first argument, so the same code works in
 * Server Components (createServerClient from @supabase/ssr) and in the browser.
 * RLS decides what each user can see; these functions never use the service role key.
 *
 * Errors: functions throw QueryError; pages can catch it and show a friendly message.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Category,
  PriceRange,
  Database,
  Order,
  OrderStatus,
  OrderWithItems,
  Paged,
  Product,
  ProductFilters,
  ProductWithCategory,
} from '../types/db';
import { pesoToCents } from './money';

export type DB = SupabaseClient<Database>;

export class QueryError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'QueryError';
  }
}

const PRODUCT_COLUMNS =
  'id, slug, name, brand, description, specs, price_cents, compare_at_cents, stock, category_id, images, is_active, is_featured, created_at, updated_at';
const PRODUCT_WITH_CATEGORY = `${PRODUCT_COLUMNS}, category:categories!inner(name, slug)`;

const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 48;

// --- helpers ---------------------------------------------------------------

function toProduct<T extends { specs: unknown }>(row: T): Omit<T, 'specs'> & { specs: Record<string, string> } {
  const specs: Record<string, string> = {};
  if (row.specs && typeof row.specs === 'object' && !Array.isArray(row.specs)) {
    for (const [k, v] of Object.entries(row.specs as Record<string, unknown>)) {
      if (v !== null && v !== undefined) specs[k] = String(v);
    }
  }
  return { ...row, specs };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Turns what the shopper typed into a prefix search for Postgres full-text search.
 * "wireless earb" -> "wireless:* & earb:*" (every word must match the start of a word in the
 * name, brand or description). Hyphenated words stay whole ("usb-c:*"), so Postgres splits them
 * the same way it split the product text. Operators and quotes are removed, so user input can
 * never break the query. Returns null when nothing searchable is left (then: no search filter).
 */
export function toPrefixQuery(input: string): string | null {
  const words = input
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .map((w) => w.replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-').slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);
  return words.length ? words.map((w) => `${w}:*`).join(' & ') : null;
}

/** Turns URL search params (e.g. from a Next.js page) into ProductFilters. Bad values are dropped. */
export function filtersFromSearchParams(sp: Record<string, string | string[] | undefined>): ProductFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;
  const num = (k: string) => {
    const v = one(k);
    const n = v === undefined || v === '' ? NaN : Number(v);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const sort = one('sort');
  const brands = one('brand');
  let minPrice = num('min');
  let maxPrice = num('max');
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];
  return {
    q: one('q')?.trim().slice(0, 100) || undefined,
    category: one('category')?.match(/^[a-z0-9-]+$/) ? one('category') : undefined,
    brands: brands ? brands.split(',').map((b) => b.trim()).filter(Boolean).slice(0, 20) : undefined,
    minPrice,
    maxPrice,
    inStockOnly: one('instock') === '1',
    sort: sort === 'price-asc' || sort === 'price-desc' || sort === 'name' || sort === 'newest' ? sort : undefined,
    page: num('page'),
  };
}

// --- catalog (public) ------------------------------------------------------

export async function listCategories(db: DB): Promise<Category[]> {
  const { data, error } = await db.from('categories').select('id, name, slug, sort_order').order('sort_order');
  if (error) throw new QueryError('Could not load categories', error);
  return data;
}

/** Distinct brands of active products, for the brand filter. */
export async function listBrands(db: DB, categorySlug?: string): Promise<string[]> {
  let query = db.from('products').select('brand, category:categories!inner(slug)').eq('is_active', true);
  if (categorySlug) query = query.eq('category.slug', categorySlug);
  const { data, error } = await query;
  if (error) throw new QueryError('Could not load brands', error);
  return [...new Set(data.map((r) => r.brand))].sort();
}

export async function listFeaturedProducts(db: DB, limit = 8): Promise<ProductWithCategory[]> {
  const { data, error } = await db
    .from('products')
    .select(PRODUCT_WITH_CATEGORY)
    .eq('is_active', true)
    .eq('is_featured', true)
    .order('created_at', { ascending: false })
    .limit(clampInt(limit, 1, 24, 8));
  if (error) throw new QueryError('Could not load featured products', error);
  return data.map(toProduct) as ProductWithCategory[];
}

/** Product list with search, filters, sorting and pagination. */
export async function listProducts(db: DB, filters: ProductFilters = {}): Promise<Paged<ProductWithCategory>> {
  const pageSize = clampInt(filters.pageSize, 1, MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE);
  const page = clampInt(filters.page, 1, 10_000, 1);
  const from = (page - 1) * pageSize;

  let query = db
    .from('products')
    .select(PRODUCT_WITH_CATEGORY, { count: 'exact' })
    .eq('is_active', true);

  const tsquery = filters.q ? toPrefixQuery(filters.q) : null;
  if (tsquery) query = query.textSearch('search', tsquery, { config: 'simple' });
  if (filters.category) query = query.eq('category.slug', filters.category);
  if (filters.brands?.length) query = query.in('brand', filters.brands);
  if (filters.minPrice !== undefined) query = query.gte('price_cents', pesoToCents(filters.minPrice));
  if (filters.maxPrice !== undefined) query = query.lte('price_cents', pesoToCents(filters.maxPrice));
  if (filters.inStockOnly) query = query.gt('stock', 0);

  switch (filters.sort ?? 'newest') {
    case 'price-asc':
      query = query.order('price_cents', { ascending: true });
      break;
    case 'price-desc':
      query = query.order('price_cents', { ascending: false });
      break;
    case 'name':
      query = query.order('name', { ascending: true });
      break;
    default:
      query = query.order('created_at', { ascending: false });
  }
  query = query.order('id'); // stable order between pages

  const { data, error, count } = await query.range(from, from + pageSize - 1);
  if (error) {
    // asking for a page past the end returns 416 from PostgREST: treat as empty
    if ((error as { code?: string }).code === 'PGRST103') {
      return { items: [], total: count ?? 0, page, pageSize, pageCount: Math.ceil((count ?? 0) / pageSize) };
    }
    throw new QueryError('Could not load products', error);
  }
  const total = count ?? 0;
  return {
    items: data.map(toProduct) as ProductWithCategory[],
    total,
    page,
    pageSize,
    pageCount: Math.ceil(total / pageSize),
  };
}

/**
 * One product for the product page, or null (show 404). Hidden products are null for everyone,
 * admins included, so the storefront never shows them (admins edit them in /admin).
 */
export async function getProductBySlug(db: DB, slug: string): Promise<ProductWithCategory | null> {
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  const { data, error } = await db
    .from('products')
    .select(PRODUCT_WITH_CATEGORY)
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw new QueryError('Could not load product', error);
  return data ? (toProduct(data) as ProductWithCategory) : null;
}

/**
 * Cheapest and most expensive active product (optionally in one category), for the price filter's
 * placeholders or slider. Null when there are no products.
 */
export async function getPriceRange(db: DB, categorySlug?: string): Promise<PriceRange | null> {
  const edge = (ascending: boolean) => {
    let query = db.from('products').select('price_cents, category:categories!inner(slug)').eq('is_active', true);
    if (categorySlug) query = query.eq('category.slug', categorySlug);
    return query.order('price_cents', { ascending }).limit(1).maybeSingle();
  };
  const [low, high] = await Promise.all([edge(true), edge(false)]);
  if (low.error || high.error) throw new QueryError('Could not load price range', low.error ?? high.error);
  if (!low.data || !high.data) return null;
  return { minCents: low.data.price_cents, maxCents: high.data.price_cents };
}

/** Products by id, e.g. to show a guest cart from localStorage. Hidden products are left out. */
export async function getProductsByIds(db: DB, ids: string[]): Promise<Product[]> {
  const unique = [...new Set(ids)].slice(0, 100);
  if (unique.length === 0) return [];
  const { data, error } = await db.from('products').select(PRODUCT_COLUMNS).in('id', unique).eq('is_active', true);
  if (error) throw new QueryError('Could not load cart products', error);
  return data.map(toProduct) as Product[];
}

/** "You may also like": same category, excluding the current product. */
export async function listRelatedProducts(db: DB, product: Pick<Product, 'id' | 'category_id'>, limit = 4) {
  const { data, error } = await db
    .from('products')
    .select(PRODUCT_COLUMNS)
    .eq('is_active', true)
    .eq('category_id', product.category_id)
    .neq('id', product.id)
    .order('is_featured', { ascending: false })
    .limit(clampInt(limit, 1, 12, 4));
  if (error) throw new QueryError('Could not load related products', error);
  return data.map(toProduct) as Product[];
}

// --- signed-in customer -------------------------------------------------------

export async function listMyOrders(db: DB): Promise<Order[]> {
  const { data, error } = await db
    .from('orders')
    .select('*')
    .neq('status', 'pending') // unpaid checkouts are not shown to customers
    .order('created_at', { ascending: false });
  if (error) throw new QueryError('Could not load orders', error);
  return data;
}

/** Order with its items. RLS returns null if it is not the user's order (unless admin). */
export async function getOrder(db: DB, orderId: string): Promise<OrderWithItems | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const { data, error } = await db.from('orders').select('*, items:order_items(*)').eq('id', orderId).maybeSingle();
  if (error) throw new QueryError('Could not load order', error);
  return data as OrderWithItems | null;
}

/**
 * Order for the checkout success page (`/checkout/success?session_id=cs_...`).
 * May still be `pending` for a few seconds until the Stripe webhook arrives: show
 * "Confirming your payment..." and refresh. RLS returns null if it is not the user's order.
 */
export async function getOrderBySessionId(db: DB, sessionId: string): Promise<OrderWithItems | null> {
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId)) return null;
  const { data, error } = await db
    .from('orders')
    .select('*, items:order_items(*)')
    .eq('stripe_session_id', sessionId)
    .maybeSingle();
  if (error) throw new QueryError('Could not load order', error);
  return data as OrderWithItems | null;
}

// --- admin (RLS blocks these for non-admins) -----------------------------------

export async function isAdmin(db: DB): Promise<boolean> {
  const { data, error } = await db.rpc('is_admin');
  if (error) return false;
  return data === true;
}

export type AdminProductView = 'all' | 'active' | 'hidden' | 'low';

/** Products for /admin, hidden ones included (RLS shows those to admins only). */
export async function listAdminProducts(
  db: DB,
  opts: { q?: string; view?: AdminProductView; page?: number; pageSize?: number; lowStockThreshold?: number } = {},
): Promise<Paged<ProductWithCategory>> {
  const pageSize = clampInt(opts.pageSize, 1, 100, 20);
  const page = clampInt(opts.page, 1, 10_000, 1);
  let query = db.from('products').select(PRODUCT_WITH_CATEGORY, { count: 'exact' });
  const tsquery = opts.q ? toPrefixQuery(opts.q) : null;
  if (tsquery) query = query.textSearch('search', tsquery, { config: 'simple' });
  if (opts.view === 'active') query = query.eq('is_active', true);
  if (opts.view === 'hidden') query = query.eq('is_active', false);
  if (opts.view === 'low') query = query.lte('stock', clampInt(opts.lowStockThreshold, 0, 1000, 5)).order('stock');
  const { data, error, count } = await query
    .order('name')
    .order('id')
    .range((page - 1) * pageSize, page * pageSize - 1);
  const total = count ?? 0;
  const pageCount = Math.ceil(total / pageSize);
  if (error) {
    if ((error as { code?: string }).code === 'PGRST103') return { items: [], total, page, pageSize, pageCount }; // past the end
    throw new QueryError('Could not load products', error);
  }
  return { items: data.map(toProduct) as ProductWithCategory[], total, page, pageSize, pageCount };
}

/** One product for the admin edit page, hidden or not. */
export async function getAdminProduct(db: DB, id: string): Promise<ProductWithCategory | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await db.from('products').select(PRODUCT_WITH_CATEGORY).eq('id', id).maybeSingle();
  if (error) throw new QueryError('Could not load product', error);
  return data ? (toProduct(data) as ProductWithCategory) : null;
}

/** Names of the customers in an order list: user id → full name. */
export async function getCustomerNames(db: DB, userIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map();
  const { data, error } = await db.from('profiles').select('id, full_name').in('id', unique);
  if (error) throw new QueryError('Could not load customers', error);
  return new Map(data.flatMap((p) => (p.full_name ? [[p.id, p.full_name] as const] : [])));
}

export async function listAllOrders(db: DB, opts: { status?: OrderStatus; page?: number; pageSize?: number } = {}) {
  const pageSize = clampInt(opts.pageSize, 1, 100, 20);
  const page = clampInt(opts.page, 1, 10_000, 1);
  let query = db.from('orders').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (opts.status) query = query.eq('status', opts.status);
  const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw new QueryError('Could not load orders', error);
  const total = count ?? 0;
  return { items: data, total, page, pageSize, pageCount: Math.ceil(total / pageSize) } satisfies Paged<Order>;
}

const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['cancelled'],
  paid: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

/** Allowed next statuses, for the admin status dropdown. */
export function nextStatuses(status: OrderStatus): OrderStatus[] {
  return NEXT_STATUS[status];
}

/**
 * Low-level status change. Admin UI: use the server action `updateOrderStatus` in
 * src/app/actions/admin.ts instead (role check, friendly errors, cache refresh).
 */
export async function updateOrderStatus(db: DB, orderId: string, from: OrderStatus, to: OrderStatus) {
  if (!NEXT_STATUS[from].includes(to)) throw new QueryError(`Cannot change order from ${from} to ${to}`);
  const { data, error } = await db
    .from('orders')
    .update({ status: to })
    .eq('id', orderId)
    .eq('status', from) // fails safely if someone else changed it first
    .select('id');
  if (error) throw new QueryError('Could not update order', error);
  if (!data || data.length === 0) throw new QueryError('Order was changed by someone else. Refresh and try again.');
}

export async function listLowStock(db: DB, threshold = 5): Promise<Product[]> {
  const { data, error } = await db
    .from('products')
    .select(PRODUCT_COLUMNS)
    .lte('stock', clampInt(threshold, 0, 1000, 5))
    .order('stock');
  if (error) throw new QueryError('Could not load low-stock products', error);
  return data.map(toProduct) as Product[];
}

export async function getSalesByDay(db: DB, days = 7) {
  const { data, error } = await db.rpc('sales_by_day', { p_days: clampInt(days, 1, 90, 7) });
  if (error) throw new QueryError('Could not load sales', error);
  return data.map((r) => ({ day: r.day, orders: Number(r.orders), revenueCents: Number(r.revenue_cents) }));
}
