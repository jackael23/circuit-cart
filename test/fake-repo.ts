// In-memory OrdersRepo for unit tests. Mimics the SQL rules closely enough for the logic tests;
// the real SQL is covered by test/checkout.pg.test.ts.
import type { CartLine, Json, OrderWithItems } from '../src/types/db';
import { CheckoutError, type OrdersRepo } from '../src/lib/orders-repo';

export type FakeProduct = { id: string; name: string; price_cents: number; stock: number; is_active?: boolean };

export function fakeRepo(products: FakeProduct[]) {
  const orders = new Map<string, OrderWithItems>();
  const calls: string[] = [];
  let n = 0;
  const failOn = new Set<keyof OrdersRepo>();

  const guard = (name: keyof OrdersRepo) => {
    calls.push(name);
    if (failOn.has(name)) throw new CheckoutError('server_error', `db down (${name})`);
  };

  const repo: OrdersRepo = {
    async getPrices(ids) {
      guard('getPrices');
      return new Map(products.filter((p) => ids.includes(p.id) && p.is_active !== false).map((p) => [p.id, p.price_cents]));
    },
    async createPendingOrder(userId: string, lines: CartLine[], shippingCents: number) {
      guard('createPendingOrder');
      for (const l of lines) {
        const p = products.find((x) => x.id === l.productId);
        if (!p || p.is_active === false) throw new CheckoutError('unavailable', 'An item in your cart is no longer available.');
        if (l.qty > p.stock) throw new CheckoutError('out_of_stock', `Not enough stock for ${p.name}`);
      }
      const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      const items = lines.map((l, i) => {
        const p = products.find((x) => x.id === l.productId)!;
        return { id: i + 1, order_id: id, product_id: p.id, product_name: p.name, unit_price_cents: p.price_cents, qty: l.qty };
      });
      const subtotal = items.reduce((s, i) => s + i.unit_price_cents * i.qty, 0);
      orders.set(id, {
        id, user_id: userId, status: 'pending', subtotal_cents: subtotal, shipping_cents: shippingCents,
        total_cents: subtotal + shippingCents, currency: 'php', stripe_session_id: null, stripe_payment_intent: null,
        shipping_address: null, stock_issue: false, created_at: '', paid_at: null, updated_at: '', items,
      });
      return id;
    },
    async getOrder(id) {
      guard('getOrder');
      return orders.get(id) ?? null;
    },
    async attachSession(id, sessionId) {
      guard('attachSession');
      const o = orders.get(id);
      if (o && o.status === 'pending') o.stripe_session_id = sessionId;
    },
    async markPaid(id, sessionId, pi) {
      guard('markPaid');
      const o = orders.get(id);
      if (!o || o.status !== 'pending') return false;
      for (const item of o.items) {
        const p = products.find((x) => x.id === item.product_id)!;
        if (p.stock >= item.qty) p.stock -= item.qty;
        else o.stock_issue = true;
      }
      Object.assign(o, { status: 'paid', stripe_session_id: sessionId, stripe_payment_intent: pi, paid_at: 'now' });
      return true;
    },
    async cancelPending(id) {
      guard('cancelPending');
      const o = orders.get(id);
      if (!o || o.status !== 'pending') return false;
      o.status = 'cancelled';
      return true;
    },
    async saveShippingAddress(id, address: Json) {
      guard('saveShippingAddress');
      const o = orders.get(id);
      if (o && o.shipping_address === null) o.shipping_address = address;
    },
  };
  return { repo, orders, products, calls, failOn };
}

export const P = {
  earbuds: { id: '11111111-1111-4111-8111-111111111111', name: 'Alon Buds Pro', price_cents: 129_900, stock: 10 },
  charger: { id: '22222222-2222-4222-8222-222222222222', name: 'Kidlat 65W Charger', price_cents: 89_900, stock: 1 },
  watch: { id: '33333333-3333-4333-8333-333333333333', name: 'Oras Fit Watch', price_cents: 349_900, stock: 5 },
  hidden: { id: '44444444-4444-4444-8444-444444444444', name: 'Old Cable', price_cents: 9_900, stock: 5, is_active: false },
};
export const freshProducts = (): FakeProduct[] => Object.values(P).map((p) => ({ ...p }));
