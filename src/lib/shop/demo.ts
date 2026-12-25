/**
 * In-memory catalog for DEMO MODE: the same rules as src/lib/queries.ts (active only, prefix
 * search, filters, sort, paging), run over demo-data.ts. Pure functions, no 'server-only',
 * so they can be unit tested. Real mode never touches this file.
 */
import type { Category, Paged, PriceRange, Product, ProductFilters, ProductWithCategory } from '../../types/db';
import { pesoToCents } from '../money';
import { demoCategories, demoProducts } from './demo-data';

const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 48;

const active = () => demoProducts.filter((p) => p.is_active);
const categoryById = new Map(demoCategories.map((c) => [c.id, c]));
const categorySlugOf = (p: Product) => categoryById.get(p.category_id)?.slug;

function withCategory(p: Product): ProductWithCategory {
  const c = categoryById.get(p.category_id);
  return { ...p, category: { name: c?.name ?? '', slug: c?.slug ?? '' } };
}

function clampInt(v: number | undefined, min: number, max: number, fallback: number) {
  if (v === undefined || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(v)));
}

/** Same word rules as toPrefixQuery(): every typed word must start a word in name, brand or description. */
export function demoMatches(p: Product, q: string): boolean {
  const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  const wanted = words(q).map((w) => w.replace(/^-+|-+$/g, '')).filter(Boolean).slice(0, 8);
  if (!wanted.length) return true;
  const have = words(`${p.name} ${p.brand} ${p.description ?? ''}`);
  return wanted.every((w) => have.some((h) => h.startsWith(w)));
}

export function demoCategoriesList(): Category[] {
  return [...demoCategories].sort((a, b) => a.sort_order - b.sort_order);
}

export function demoBrands(categorySlug?: string): string[] {
  return [...new Set(active().filter((p) => !categorySlug || categorySlugOf(p) === categorySlug).map((p) => p.brand))].sort();
}

export function demoPriceRange(categorySlug?: string): PriceRange | null {
  const prices = active()
    .filter((p) => !categorySlug || categorySlugOf(p) === categorySlug)
    .map((p) => p.price_cents);
  return prices.length ? { minCents: Math.min(...prices), maxCents: Math.max(...prices) } : null;
}

export function demoFeatured(limit = 8): ProductWithCategory[] {
  return active()
    .filter((p) => p.is_featured)
    .slice(0, clampInt(limit, 1, 24, 8))
    .map(withCategory);
}

export function demoListProducts(filters: ProductFilters = {}): Paged<ProductWithCategory> {
  const pageSize = clampInt(filters.pageSize, 1, MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE);
  const page = clampInt(filters.page, 1, 10_000, 1);
  let items = active();
  if (filters.q) items = items.filter((p) => demoMatches(p, filters.q!));
  if (filters.category) items = items.filter((p) => categorySlugOf(p) === filters.category);
  if (filters.brands?.length) items = items.filter((p) => filters.brands!.includes(p.brand));
  if (filters.minPrice !== undefined) items = items.filter((p) => p.price_cents >= pesoToCents(filters.minPrice!));
  if (filters.maxPrice !== undefined) items = items.filter((p) => p.price_cents <= pesoToCents(filters.maxPrice!));
  if (filters.inStockOnly) items = items.filter((p) => p.stock > 0);

  const byId = (a: Product, b: Product) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const sorters: Record<string, (a: Product, b: Product) => number> = {
    'price-asc': (a, b) => a.price_cents - b.price_cents || byId(a, b),
    'price-desc': (a, b) => b.price_cents - a.price_cents || byId(a, b),
    name: (a, b) => a.name.localeCompare(b.name) || byId(a, b),
    newest: (a, b) => b.created_at.localeCompare(a.created_at) || byId(a, b),
  };
  items = [...items].sort(sorters[filters.sort ?? 'newest']);

  const total = items.length;
  const from = (page - 1) * pageSize;
  return {
    items: items.slice(from, from + pageSize).map(withCategory),
    total,
    page,
    pageSize,
    pageCount: Math.ceil(total / pageSize),
  };
}

export function demoProductBySlug(slug: string): ProductWithCategory | null {
  const p = active().find((x) => x.slug === slug);
  return p ? withCategory(p) : null;
}

export function demoRelated(product: Pick<Product, 'id' | 'category_id'>, limit = 4): Product[] {
  return active()
    .filter((p) => p.category_id === product.category_id && p.id !== product.id)
    .sort((a, b) => Number(b.is_featured) - Number(a.is_featured))
    .slice(0, limit);
}

export function demoProductsByIds(ids: string[]): Product[] {
  const wanted = new Set(ids);
  return active().filter((p) => wanted.has(p.id));
}
