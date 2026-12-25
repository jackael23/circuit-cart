/**
 * Checks for admin input. Everything from the browser is untrusted, even from an admin.
 * Same limits as the database (supabase/migrations/..._init.sql), with friendlier messages.
 */
import { AdminError, type FieldErrors, type ProductWriteInput } from './types';
import type { OrderStatus } from '../../types/db';

export const PRODUCT_IMAGE_BUCKET = 'product-images';
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // same as the bucket's file_size_limit
export const MAX_IMAGES_PER_PRODUCT = 8;
export const MAX_PRICE_PESOS = 1_000_000;
export const MAX_STOCK = 100_000;
const MAX_SPECS = 30;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ORDER_STATUSES: readonly OrderStatus[] = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'];

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && (ORDER_STATUSES as readonly string[]).includes(value);
}

/** "Alon Buds Pro (ANC) – Black!" → "alon-buds-pro-anc-black" */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // ñ → n, é → e
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

type Raw = FormData | Record<string, unknown>;

function field(raw: Raw, name: string): string {
  const v = raw instanceof FormData ? raw.get(name) : raw[name];
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return ''; // files and objects are ignored
}

function checkbox(raw: Raw, name: string): boolean {
  const v = raw instanceof FormData ? raw.get(name) : raw[name];
  return v === true || v === 'on' || v === 'true' || v === '1';
}

/** "1,299.50" or "1299.5" → 129950 centavos. null = empty. NaN = not a valid amount. */
export function parsePesos(text: string): number | null {
  const t = text.trim().replace(/^₱\s*/, '').replace(/,/g, '');
  if (t === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  const [whole, frac = ''] = t.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/**
 * Specs from the form: one "Label: value" per line, or a JSON object.
 *   Battery: 8 h
 *   Bluetooth: 5.3
 */
export function parseSpecs(input: unknown): Record<string, string> {
  const specs: Record<string, string> = {};
  if (input && typeof input === 'object' && !Array.isArray(input) && !(input instanceof FormData)) {
    for (const [k, v] of Object.entries(input)) if (v !== null && v !== undefined) specs[k.trim()] = String(v).trim();
  } else if (typeof input === 'string' && input.trim().startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch {
      throw new Error('Specs: not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Specs: use "Label: value" lines.');
    return parseSpecs(parsed);
  } else if (typeof input === 'string') {
    for (const line of input.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const i = line.indexOf(':');
      if (i <= 0) throw new Error(`Specs: "${line.trim().slice(0, 40)}" needs a colon, like "Battery: 8 h".`);
      specs[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  const entries = Object.entries(specs).filter(([k, v]) => k && v);
  if (entries.length > MAX_SPECS) throw new Error(`Specs: at most ${MAX_SPECS} lines.`);
  for (const [k, v] of entries) {
    if (k.length > 40) throw new Error(`Specs: label "${k.slice(0, 20)}..." is too long (max 40).`);
    if (v.length > 200) throw new Error(`Specs: value of "${k}" is too long (max 200).`);
  }
  return Object.fromEntries(entries);
}

/**
 * Product form → checked values. Throws AdminError('invalid_input') with one message per field.
 * Form field names: name, slug (blank = from name), brand, description, price, compareAt,
 * stock, categoryId, specs, isActive, isFeatured.
 */
export function parseProductInput(raw: Raw): ProductWriteInput {
  const errors: FieldErrors = {};

  const name = field(raw, 'name').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 140) errors.name = 'Name must be 2 to 140 characters.';

  const slugText = field(raw, 'slug').trim().toLowerCase();
  const slug = slugText || slugify(name);
  if (!SLUG.test(slug) || slug.length > 80) {
    errors.slug = 'Use only small letters, numbers and dashes (e.g. alon-buds-pro).';
  }

  const brand = field(raw, 'brand').trim().replace(/\s+/g, ' ');
  if (brand.length < 1 || brand.length > 60) errors.brand = 'Brand is required (max 60 characters).';

  const description = field(raw, 'description').trim();
  if (description.length > 4000) errors.description = 'Description is too long (max 4,000 characters).';

  const price = parsePesos(field(raw, 'price'));
  if (price === null || Number.isNaN(price)) errors.price = 'Enter a price like 1299 or 1,299.50.';
  else if (price > MAX_PRICE_PESOS * 100) errors.price = 'Price is too high.';

  const compareAt = parsePesos(field(raw, 'compareAt'));
  if (compareAt !== null && Number.isNaN(compareAt)) errors.compareAt = 'Enter a price like 1499, or leave it empty.';
  else if (compareAt !== null && price !== null && !Number.isNaN(price) && compareAt <= price) {
    errors.compareAt = 'The "was" price must be higher than the price, or empty.';
  } else if (compareAt !== null && compareAt > MAX_PRICE_PESOS * 100) errors.compareAt = 'Price is too high.';

  const stockText = field(raw, 'stock').trim();
  const stock = stockText === '' ? 0 : Number(stockText);
  if (!/^\d+$/.test(stockText || '0') || stock > MAX_STOCK) errors.stock = `Stock must be a whole number from 0 to ${MAX_STOCK.toLocaleString('en-PH')}.`;

  const categoryText = field(raw, 'categoryId').trim();
  const categoryId = Number(categoryText);
  if (!/^\d+$/.test(categoryText) || categoryId < 1) errors.categoryId = 'Choose a category.';

  let specs: Record<string, string> = {};
  try {
    specs = parseSpecs(raw instanceof FormData ? field(raw, 'specs') : raw.specs);
  } catch (e) {
    errors.specs = (e as Error).message;
  }

  if (Object.keys(errors).length > 0) {
    throw new AdminError('invalid_input', 'Please fix the highlighted fields.', errors);
  }
  return {
    name,
    slug,
    brand,
    description,
    specs,
    price_cents: price as number,
    compare_at_cents: compareAt,
    stock,
    category_id: categoryId,
    is_active: checkbox(raw, 'isActive'),
    is_featured: checkbox(raw, 'isFeatured'),
  };
}

export type ImageType = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' };

/** File type from the first bytes. The browser's file.type and the file name are not trusted. */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) return { mime: 'image/png', ext: 'png' };
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/**
 * Storage path of one of OUR product images, from its public URL, or null if the URL is not
 * an image of this product in our bucket. Stops an admin form from deleting other files.
 *   https://x.supabase.co/storage/v1/object/public/product-images/<productId>/<uuid>.webp
 */
export function imagePathFromUrl(url: string, productId: string, publicBase: string): string | null {
  const prefix = `${publicBase.replace(/\/+$/, '')}/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`;
  if (!url.startsWith(prefix)) return null;
  const path = url.slice(prefix.length);
  const re = new RegExp(`^${productId.toLowerCase()}/[0-9a-f-]{36}\\.(jpg|png|webp)$`);
  return re.test(path) ? path : null;
}
