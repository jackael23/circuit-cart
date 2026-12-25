/**
 * One door for the storefront pages. Picks the data source:
 *   - REAL MODE (Supabase keys in .env.local): Jarvis's queries.ts / catalog.ts with the user's
 *     Supabase client (RLS on).
 *   - DEMO MODE (no keys yet): the sample catalog in demo.ts, so the UI runs right after
 *     `npm install` + `npm run dev`. Login and checkout are switched off in demo mode.
 * Pages never import queries.ts or demo.ts directly, only this file.
 */
import 'server-only';
import type { CartLine, CartView, Category, ProductWithCategory } from '../../types/db';
import { loadCatalogPage, loadProductPage, type CatalogPage, type ProductPage, type SearchParams } from '../catalog';
import { buildCartView } from '../cart/cart';
import { cleanCartLines } from '../cart/lines';
import { filtersFromSearchParams, getProductsByIds, isAdmin, listCategories, listFeaturedProducts } from '../queries';
import * as demo from './demo';

export function isDemoMode(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return !url || !key;
}

async function db() {
  const { createClient } = await import('../supabase/server');
  return createClient();
}

export async function getCategories(): Promise<Category[]> {
  return isDemoMode() ? demo.demoCategoriesList() : listCategories(await db());
}

export async function getFeatured(limit = 8): Promise<ProductWithCategory[]> {
  return isDemoMode() ? demo.demoFeatured(limit) : listFeaturedProducts(await db(), limit);
}

export async function getCatalogPage(searchParams: SearchParams): Promise<CatalogPage> {
  if (!isDemoMode()) return loadCatalogPage(await db(), searchParams);
  const filters = filtersFromSearchParams(searchParams);
  const categories = demo.demoCategoriesList();
  const activeCategory = filters.category ? (categories.find((c) => c.slug === filters.category) ?? null) : null;
  return {
    filters,
    result: demo.demoListProducts(filters),
    categories,
    brands: demo.demoBrands(filters.category),
    priceRange: demo.demoPriceRange(filters.category),
    activeCategory,
    unknownCategory: Boolean(filters.category) && activeCategory === null,
  };
}

export async function getProductPage(slug: string): Promise<ProductPage | null> {
  if (!isDemoMode()) return loadProductPage(await db(), slug);
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  const product = demo.demoProductBySlug(slug);
  return product ? { product, related: demo.demoRelated(product, 4) } : null;
}

/** Cart view for guest lines from localStorage (prices and stock always come from the server). */
export async function getGuestCartView(rawLines: unknown): Promise<CartView> {
  const { lines } = cleanCartLines(rawLines);
  const ids = lines.map((l: CartLine) => l.productId);
  const products = isDemoMode() ? demo.demoProductsByIds(ids) : await getProductsByIds(await db(), ids);
  const byId = new Map(products.map((p) => [p.id, p]));
  return buildCartView(
    lines.map((l) => {
      const p = byId.get(l.productId);
      return {
        productId: l.productId,
        qty: l.qty,
        product: p
          ? {
              id: p.id,
              slug: p.slug,
              name: p.name,
              brand: p.brand,
              price_cents: p.price_cents,
              compare_at_cents: p.compare_at_cents,
              stock: p.stock,
              images: p.images,
              is_active: p.is_active,
            }
          : null,
      };
    }),
  );
}

/** Signed-in user (real mode only), for the header and the cart. */
export async function getSignedInUser(): Promise<{ id: string; email: string | null } | null> {
  if (isDemoMode()) return null;
  const { verifiedUser } = await import('../auth/user');
  return verifiedUser(await db());
}

/** Only decides if the header shows the Admin link. The /admin pages and actions check the role themselves. */
export async function canSeeAdminLink(): Promise<boolean> {
  return isDemoMode() ? false : isAdmin(await db());
}
