/**
 * Catalog page helpers (M2): everything the /products and /products/[slug] pages need, in one call.
 * Mira's pages call these from Server Components:
 *
 *   const data = await loadCatalogPage(db, await searchParams);
 *   const page = await loadProductPage(db, slug); if (!page) notFound();
 *
 * Links in the filter sidebar, sort dropdown and pagination use catalogHref(), so the URL is
 * always the single source of truth (works with Back/Forward, sharing and refresh).
 */
import type { Category, Paged, PriceRange, Product, ProductFilters, ProductWithCategory } from '../types/db';
import {
  type DB,
  filtersFromSearchParams,
  getPriceRange,
  getProductBySlug,
  listBrands,
  listCategories,
  listProducts,
  listRelatedProducts,
} from './queries';

export type SearchParams = Record<string, string | string[] | undefined>;

export type CatalogPage = {
  filters: ProductFilters;
  result: Paged<ProductWithCategory>;
  categories: Category[];
  /** Brands for the brand filter (only those in the chosen category). */
  brands: string[];
  priceRange: PriceRange | null;
  /** The chosen category, or null when none was chosen. */
  activeCategory: Category | null;
  /** True when ?category= names a category that does not exist: show 404. */
  unknownCategory: boolean;
};

export async function loadCatalogPage(db: DB, searchParams: SearchParams): Promise<CatalogPage> {
  const filters = filtersFromSearchParams(searchParams);
  const [result, categories, brands, priceRange] = await Promise.all([
    listProducts(db, filters),
    listCategories(db),
    listBrands(db, filters.category),
    getPriceRange(db, filters.category),
  ]);
  const activeCategory = filters.category ? (categories.find((c) => c.slug === filters.category) ?? null) : null;
  return {
    filters,
    result,
    categories,
    brands,
    priceRange,
    activeCategory,
    unknownCategory: Boolean(filters.category) && activeCategory === null,
  };
}

export type ProductPage = { product: ProductWithCategory; related: Product[] };

/** Product page data, or null (call notFound()). */
export async function loadProductPage(db: DB, slug: string): Promise<ProductPage | null> {
  const product = await getProductBySlug(db, slug);
  if (!product) return null;
  const related = await listRelatedProducts(db, product, 4);
  return { product, related };
}

/**
 * Builds a catalog link from the current filters plus a change, e.g.
 *   catalogHref(filters, { sort: 'price-asc' })      -> "/products?sort=price-asc"
 *   catalogHref(filters, { category: undefined })    -> removes the category
 *   catalogHref(filters, { page: 3 })                -> keeps every filter, page 3
 * Any change other than `page` goes back to page 1 (the old page may not exist any more).
 * Defaults are left out of the URL (no sort=newest, no page=1), so links stay short and stable.
 */
export function catalogHref(current: ProductFilters, change: Partial<ProductFilters> = {}, base = '/products'): string {
  const f: ProductFilters = { ...current, ...change };
  if (!('page' in change)) f.page = undefined;
  const sp = new URLSearchParams();
  if (f.q) sp.set('q', f.q);
  if (f.category) sp.set('category', f.category);
  if (f.brands?.length) sp.set('brand', f.brands.join(','));
  if (f.minPrice !== undefined) sp.set('min', String(f.minPrice));
  if (f.maxPrice !== undefined) sp.set('max', String(f.maxPrice));
  if (f.inStockOnly) sp.set('instock', '1');
  if (f.sort && f.sort !== 'newest') sp.set('sort', f.sort);
  if (f.page && f.page > 1) sp.set('page', String(Math.floor(f.page)));
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Adds or removes one brand (for brand checkboxes). */
export function toggleBrand(current: ProductFilters, brand: string): string[] | undefined {
  const set = new Set(current.brands ?? []);
  if (set.has(brand)) set.delete(brand);
  else set.add(brand);
  return set.size ? [...set].sort() : undefined;
}

/**
 * Page numbers for the pagination bar, with '…' for gaps:
 *   pageNumbers(5, 10) -> [1, '…', 4, 5, 6, '…', 10]
 *   pageNumbers(2, 4)  -> [1, 2, 3, 4]
 */
export function pageNumbers(page: number, pageCount: number): (number | '…')[] {
  if (pageCount <= 1) return pageCount === 1 ? [1] : [];
  const p = Math.min(Math.max(1, Math.floor(page)), pageCount);
  const keep = new Set([1, pageCount, p - 1, p, p + 1].filter((n) => n >= 1 && n <= pageCount));
  // avoid a lonely '…' that hides just one number
  if (keep.has(3) && !keep.has(2)) keep.add(2);
  if (keep.has(pageCount - 2) && !keep.has(pageCount - 1)) keep.add(pageCount - 1);
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  for (const n of sorted) {
    const prev = out[out.length - 1];
    if (typeof prev === 'number' && n - prev > 1) out.push('…');
    out.push(n);
  }
  return out;
}

/** "Showing 13–24 of 39 products" numbers. */
export function resultRange(result: Pick<Paged<unknown>, 'page' | 'pageSize' | 'total' | 'items'>) {
  if (result.items.length === 0) return { from: 0, to: 0, total: result.total };
  const from = (result.page - 1) * result.pageSize + 1;
  return { from, to: from + result.items.length - 1, total: result.total };
}
