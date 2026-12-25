/**
 * Cart line rules shared by the browser (guest cart in localStorage) and the server.
 * Pure functions: no Next.js, no Supabase, safe to import in Client Components.
 */
import type { CartLine } from '../../types/db';

/** Same limits as checkout and the database. */
export const MAX_CART_LINES = 50;
export const MAX_QTY = 99;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isProductId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/**
 * Cleans a guest cart that came from localStorage (or anything else untrusted).
 * Never throws: bad lines are dropped, duplicates are added up, qty is kept within 1..99,
 * and only the first 50 products are kept.
 */
export function cleanCartLines(input: unknown): { lines: CartLine[]; dropped: number } {
  if (!Array.isArray(input)) return { lines: [], dropped: input == null ? 0 : 1 };
  const merged = new Map<string, number>();
  let dropped = 0;
  for (const raw of input.slice(0, 500)) {
    const line = raw as Partial<CartLine> | null;
    const qty = typeof line?.qty === 'number' ? Math.floor(line.qty) : NaN;
    if (!isProductId(line?.productId) || !Number.isFinite(qty) || qty < 1) {
      dropped++;
      continue;
    }
    const id = line.productId.toLowerCase();
    merged.set(id, Math.min(MAX_QTY, (merged.get(id) ?? 0) + qty));
  }
  if (input.length > 500) dropped += input.length - 500;
  const lines = [...merged].map(([productId, qty]) => ({ productId, qty }));
  if (lines.length > MAX_CART_LINES) dropped += lines.length - MAX_CART_LINES;
  return { lines: lines.slice(0, MAX_CART_LINES), dropped };
}
