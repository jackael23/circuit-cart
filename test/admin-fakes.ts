// In-memory fakes for the admin logic tests (no server, no network).
import type { AdminAuth } from '../src/lib/admin/auth';
import type { AdminRepo, LowStockRow, ProductRow } from '../src/lib/admin/repo';
import type { AdminDeps } from '../src/lib/admin/run';
import { AdminError, type AdminUser, type OrderStatusCount } from '../src/lib/admin/types';
import type { OrderStatus, UserRole } from '../src/types/db';

export const BASE = 'https://proj.supabase.test';
export const P1 = '11111111-1111-4111-8111-111111111111';
export const P2 = '22222222-2222-4222-8222-222222222222';
export const ORDER = '33333333-3333-4333-8333-333333333333';

export function fakeAuth(user: AdminUser | null, role: UserRole | null, opts: { roleThrows?: boolean } = {}) {
  const calls = { roleOf: 0 };
  const auth: AdminAuth = {
    async currentUser() {
      return user;
    },
    async roleOf() {
      calls.roleOf++;
      if (opts.roleThrows) throw new Error('db down');
      return role;
    },
  };
  return { auth, calls };
}

export const ADMIN = fakeAuth({ id: 'admin-1', email: 'admin@test.local' }, 'admin').auth;

export function product(over: Partial<ProductRow> = {}): ProductRow {
  return {
    id: P1,
    slug: 'alon-buds-lite',
    name: 'Alon Buds Lite',
    brand: 'Alon Audio',
    description: '',
    specs: {},
    price_cents: 99900,
    compare_at_cents: null,
    stock: 10,
    category_id: 1,
    images: [],
    is_active: true,
    is_featured: false,
    created_at: '2026-12-11T00:00:00+00:00',
    updated_at: '2026-12-11T00:00:00+00:00',
    ...over,
  };
}

export class FakeRepo implements AdminRepo {
  products = new Map<string, ProductRow>();
  orderedProducts = new Set<string>();
  orders = new Map<string, OrderStatus>();
  uploads = new Map<string, { bytes: Uint8Array; contentType: string }>();
  removed: string[] = [];
  writes: string[] = []; // every write call, to prove nothing happens for non-admins
  failUpload = false;
  private tick = 0;
  counts: OrderStatusCount[] = [];
  sales: { day: string; orders: number; revenueCents: number }[] = [];
  slugTaken = new Set<string>();

  private stamp() {
    return `2026-12-11T00:00:${String(++this.tick).padStart(2, '0')}+00:00`;
  }
  async getProduct(id: string) {
    const p = this.products.get(id);
    return p ? structuredClone(p) : null;
  }
  async insertProduct(input: Parameters<AdminRepo['insertProduct']>[0]) {
    this.writes.push('insertProduct');
    if (this.slugTaken.has(input.slug)) throw new AdminError('slug_taken', 'Another product already uses this URL name (slug).', { slug: 'taken' });
    const row = product({ ...input, id: P2, images: [], created_at: this.stamp(), updated_at: this.stamp() });
    this.products.set(row.id, row);
    return structuredClone(row);
  }
  async updateProduct(id: string, patch: Parameters<AdminRepo['updateProduct']>[1], expected?: string) {
    this.writes.push('updateProduct');
    const p = this.products.get(id);
    if (!p || (expected && p.updated_at !== expected)) return null;
    const next = { ...p, ...patch, updated_at: this.stamp() } as ProductRow;
    this.products.set(id, next);
    return structuredClone(next);
  }
  async productHasOrders(id: string) {
    return this.orderedProducts.has(id);
  }
  async deleteProduct(id: string) {
    this.writes.push('deleteProduct');
    return this.products.delete(id);
  }
  async uploadImage(path: string, bytes: Uint8Array, contentType: string) {
    this.writes.push('uploadImage');
    if (this.failUpload) throw new AdminError('server_error', 'Could not upload the image. Please try again.');
    this.uploads.set(path, { bytes, contentType });
  }
  async removeImages(paths: string[]) {
    this.writes.push('removeImages');
    this.removed.push(...paths);
  }
  publicImageUrl(path: string) {
    return `${BASE}/storage/v1/object/public/product-images/${path}`;
  }
  storageBaseUrl() {
    return BASE;
  }
  async setOrderStatus(id: string, from: OrderStatus, to: OrderStatus) {
    this.writes.push(`setOrderStatus:${from}->${to}`);
    if (this.orders.get(id) !== from) return 'conflict' as const;
    this.orders.set(id, to);
    return 'ok' as const;
  }
  async salesByDay() {
    return this.sales;
  }
  async orderCounts() {
    return this.counts;
  }
  async lowStock(threshold: number, limit: number): Promise<LowStockRow[]> {
    return [...this.products.values()]
      .filter((p) => p.stock <= threshold)
      .sort((a, b) => a.stock - b.stock)
      .slice(0, limit)
      .map(({ id, name, slug, stock, is_active }) => ({ id, name, slug, stock, is_active }));
  }
}

export function deps(repo: FakeRepo, auth: AdminAuth = ADMIN) {
  const revalidated: string[] = [];
  const logs: string[] = [];
  let n = 0;
  const d: AdminDeps = {
    auth,
    repo,
    revalidate: (what) => revalidated.push(what),
    newId: () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`,
    log: (msg) => logs.push(msg),
  };
  return { d, revalidated, logs };
}

export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46]);
export const WEBP = new Uint8Array([...'RIFF'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [...'WEBPVP8 '].map((c) => c.charCodeAt(0))));
export const fileOf = (bytes: Uint8Array, type = 'image/png') => new Blob([bytes as BlobPart], { type });
