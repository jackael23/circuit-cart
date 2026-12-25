const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

/** 129900 → "₱1,299.00" */
export function formatPeso(cents: number): string {
  return peso.format(cents / 100);
}

/** Pesos typed by a user (e.g. in a price filter) → centavos. */
export function pesoToCents(pesos: number): number {
  return Math.round(pesos * 100);
}

/** Percent off for a sale badge, or null when there is no sale. */
export function discountPercent(priceCents: number, compareAtCents: number | null): number | null {
  if (!compareAtCents || compareAtCents <= priceCents) return null;
  return Math.round((1 - priceCents / compareAtCents) * 100);
}
