// Admin logic (M5) with in-memory fakes: role check, products, images, order status, dashboard.
// Run: npx tsx --test test/admin.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireAdmin } from '../src/lib/admin/auth';
import {
  createProductCore,
  deleteProductCore,
  removeProductImageCore,
  reorderProductImagesCore,
  setProductActiveCore,
  updateProductCore,
  uploadProductImageCore,
} from '../src/lib/admin/products';
import { getAdminDashboardCore, updateOrderStatusCore } from '../src/lib/admin/orders';
import { AdminError } from '../src/lib/admin/types';
import {
  detectImageType,
  imagePathFromUrl,
  parsePesos,
  parseProductInput,
  parseSpecs,
  slugify,
} from '../src/lib/admin/validate';
import { BASE, FakeRepo, JPEG, ORDER, P1, P2, PNG, WEBP, deps, fakeAuth, fileOf, product } from './admin-fakes';

const goodForm = () => {
  const f = new FormData();
  f.set('name', 'Kidlat 65W GaN Charger');
  f.set('brand', 'Kidlat');
  f.set('description', 'Small charger.');
  f.set('price', '1,299.50');
  f.set('compareAt', '1499');
  f.set('stock', '25');
  f.set('categoryId', '2');
  f.set('specs', 'Output: 65 W\nPorts: 2x USB-C, 1x USB-A\n');
  f.set('isActive', 'on');
  return f;
};

// ------------------------------------------------------------------ role check
test('requireAdmin: not logged in → login_required; customer → forbidden; admin → user', async () => {
  await assert.rejects(requireAdmin(fakeAuth(null, null).auth), (e: AdminError) => e.code === 'login_required');
  await assert.rejects(requireAdmin(fakeAuth({ id: 'c', email: null }, 'customer').auth), (e: AdminError) => e.code === 'forbidden');
  const u = await requireAdmin(fakeAuth({ id: 'a', email: 'a@x' }, 'admin').auth);
  assert.equal(u.id, 'a');
});

test('requireAdmin fails closed when the role cannot be read', async () => {
  await assert.rejects(requireAdmin(fakeAuth({ id: 'a', email: null }, 'admin', { roleThrows: true }).auth), (e: AdminError) => e.code === 'forbidden');
  await assert.rejects(requireAdmin(fakeAuth({ id: 'a', email: null }, null).auth), (e: AdminError) => e.code === 'forbidden');
});

test('every admin action refuses a customer and a guest BEFORE touching data', async () => {
  for (const [auth, code] of [
    [fakeAuth({ id: 'c', email: null }, 'customer').auth, 'forbidden'],
    [fakeAuth(null, null).auth, 'login_required'],
  ] as const) {
    const repo = new FakeRepo();
    repo.products.set(P1, product({ images: [`${BASE}/storage/v1/object/public/product-images/${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.png`] }));
    repo.orders.set(ORDER, 'paid');
    const { d, revalidated } = deps(repo, auth);
    const results = await Promise.all([
      createProductCore(d, goodForm()),
      updateProductCore(d, P1, goodForm()),
      setProductActiveCore(d, P1, false),
      deleteProductCore(d, P1),
      uploadProductImageCore(d, P1, fileOf(PNG)),
      removeProductImageCore(d, P1, repo.products.get(P1)!.images[0]),
      reorderProductImagesCore(d, P1, repo.products.get(P1)!.images),
      updateOrderStatusCore(d, ORDER, 'paid', 'shipped'),
      getAdminDashboardCore(d),
    ]);
    for (const r of results) {
      assert.equal(r.ok, false);
      assert.equal(!r.ok && r.code, code);
    }
    assert.deepEqual(repo.writes, [], 'no write reached the database');
    assert.deepEqual(revalidated, []);
    assert.equal(repo.orders.get(ORDER), 'paid');
  }
});

// ------------------------------------------------------------------ validation
test('parseProductInput: good form → centavos, slug from name, specs, checkboxes', () => {
  const v = parseProductInput(goodForm());
  assert.deepEqual(v, {
    name: 'Kidlat 65W GaN Charger',
    slug: 'kidlat-65w-gan-charger',
    brand: 'Kidlat',
    description: 'Small charger.',
    specs: { Output: '65 W', Ports: '2x USB-C, 1x USB-A' },
    price_cents: 129950,
    compare_at_cents: 149900,
    stock: 25,
    category_id: 2,
    is_active: true,
    is_featured: false,
  });
});

test('parseProductInput: every bad field gets its own message', () => {
  const f = new FormData();
  f.set('name', 'x');
  f.set('slug', 'Bad Slug!');
  f.set('price', '12.345');
  f.set('compareAt', 'abc');
  f.set('stock', '-1');
  f.set('categoryId', '');
  f.set('specs', 'no colon here');
  try {
    parseProductInput(f);
    assert.fail('should throw');
  } catch (e) {
    assert.ok(e instanceof AdminError);
    assert.equal(e.code, 'invalid_input');
    assert.deepEqual(Object.keys(e.fieldErrors!).sort(), ['brand', 'categoryId', 'compareAt', 'name', 'price', 'slug', 'specs', 'stock']);
  }
});

test('parseProductInput: "was" price must be higher than the price', () => {
  const f = goodForm();
  f.set('compareAt', '1299.50');
  assert.throws(() => parseProductInput(f), (e: AdminError) => !!e.fieldErrors?.compareAt);
  f.set('compareAt', '');
  assert.equal(parseProductInput(f).compare_at_cents, null);
});

test('parsePesos / slugify / parseSpecs edge cases', () => {
  assert.equal(parsePesos('₱1,299'), 129900);
  assert.equal(parsePesos('0.5'), 50);
  assert.equal(parsePesos(''), null);
  assert.ok(Number.isNaN(parsePesos('1e3')!));
  assert.ok(Number.isNaN(parsePesos('-5')!));
  assert.equal(slugify('  Señor Charger (Pro) – 2026!! '), 'senor-charger-pro-2026');
  assert.deepEqual(parseSpecs('{"Battery": 8, "Color": "Black"}'), { Battery: '8', Color: 'Black' });
  assert.deepEqual(parseSpecs('Time: 10:30\n\n'), { Time: '10:30' });
  assert.throws(() => parseSpecs(Array.from({ length: 31 }, (_, i) => `K${i}: v`).join('\n')), /at most 30/);
});

test('detectImageType reads the bytes, not the name', () => {
  assert.equal(detectImageType(PNG)?.mime, 'image/png');
  assert.equal(detectImageType(JPEG)?.ext, 'jpg');
  assert.equal(detectImageType(WEBP)?.mime, 'image/webp');
  assert.equal(detectImageType(new TextEncoder().encode('<svg onload=alert(1)>')), null);
  assert.equal(detectImageType(new TextEncoder().encode('GIF89a......')), null);
});

test('imagePathFromUrl only accepts this product\'s files in our bucket', () => {
  const ok = `${BASE}/storage/v1/object/public/product-images/${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.webp`;
  assert.equal(imagePathFromUrl(ok, P1, BASE), `${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.webp`);
  assert.equal(imagePathFromUrl(ok, P2, BASE), null, 'other product');
  assert.equal(imagePathFromUrl(ok.replace(BASE, 'https://evil.test'), P1, BASE), null, 'other host');
  assert.equal(imagePathFromUrl(`${BASE}/storage/v1/object/public/product-images/${P1}/../../x.png`, P1, BASE), null, 'path trick');
});

// ------------------------------------------------------------------ products
test('createProduct saves checked values and refreshes the shop pages', async () => {
  const repo = new FakeRepo();
  const { d, revalidated } = deps(repo);
  const res = await createProductCore(d, goodForm());
  assert.ok(res.ok);
  assert.equal(res.data.price_cents, 129950);
  assert.equal(res.message, 'Product created.');
  assert.deepEqual(revalidated, ['catalog']);
});

test('createProduct: bad form → fieldErrors, nothing saved', async () => {
  const repo = new FakeRepo();
  const f = goodForm();
  f.set('price', 'free');
  const res = await createProductCore(deps(repo).d, f);
  assert.equal(res.ok, false);
  assert.ok(!res.ok && res.fieldErrors?.price);
  assert.deepEqual(repo.writes, []);
});

test('createProduct: slug already used → slug_taken with a field error', async () => {
  const repo = new FakeRepo();
  repo.slugTaken.add('kidlat-65w-gan-charger');
  const res = await createProductCore(deps(repo).d, goodForm());
  assert.ok(!res.ok && res.code === 'slug_taken' && res.fieldErrors?.slug);
});

test('updateProduct: saves; stale form (updatedAt changed) → conflict; unknown id → not_found', async () => {
  const repo = new FakeRepo();
  repo.products.set(P1, product());
  const { d } = deps(repo);
  const first = await updateProductCore(d, P1, goodForm(), '2026-12-11T00:00:00+00:00');
  assert.ok(first.ok);
  assert.equal(first.data.name, 'Kidlat 65W GaN Charger');

  const stale = await updateProductCore(d, P1, goodForm(), '2026-12-11T00:00:00+00:00');
  assert.ok(!stale.ok && stale.code === 'conflict');

  const missing = await updateProductCore(d, P2, goodForm());
  assert.ok(!missing.ok && missing.code === 'not_found');
  const badId = await updateProductCore(d, "1' or '1'='1", goodForm());
  assert.ok(!badId.ok && badId.code === 'not_found');
});

test('setProductActive hides and shows; non-boolean is refused', async () => {
  const repo = new FakeRepo();
  repo.products.set(P1, product());
  const { d } = deps(repo);
  const hidden = await setProductActiveCore(d, P1, false);
  assert.ok(hidden.ok && hidden.data.is_active === false);
  const bad = await setProductActiveCore(d, P1, 'false');
  assert.ok(!bad.ok && bad.code === 'invalid_input');
});

test('deleteProduct: refused when the product was ordered; otherwise deletes product + our image files', async () => {
  const repo = new FakeRepo();
  const ours = `${BASE}/storage/v1/object/public/product-images/${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000009.png`;
  repo.products.set(P1, product({ images: [ours, 'https://cdn.example.com/other.png'] }));
  repo.orderedProducts.add(P1);
  const { d } = deps(repo);

  const refused = await deleteProductCore(d, P1);
  assert.ok(!refused.ok && refused.code === 'has_orders');
  assert.ok(repo.products.has(P1));

  repo.orderedProducts.clear();
  const done = await deleteProductCore(d, P1);
  assert.ok(done.ok);
  assert.equal(repo.products.has(P1), false);
  assert.deepEqual(repo.removed, [`${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000009.png`], 'only our own file is deleted');
});

// ------------------------------------------------------------------ images
test('uploadProductImage: PNG bytes → stored as .png under the product folder, added to images', async () => {
  const repo = new FakeRepo();
  repo.products.set(P1, product());
  const res = await uploadProductImageCore(deps(repo).d, P1, fileOf(PNG, 'application/octet-stream'));
  assert.ok(res.ok);
  const path = `${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.png`;
  assert.equal(repo.uploads.get(path)?.contentType, 'image/png', 'type from bytes, not from the browser');
  assert.deepEqual(res.data.images, [`${BASE}/storage/v1/object/public/product-images/${path}`]);
});

test('uploadProductImage: fake image, too big, empty and 9th image are refused before upload', async () => {
  const repo = new FakeRepo();
  repo.products.set(P1, product());
  const { d } = deps(repo);
  const html = await uploadProductImageCore(d, P1, fileOf(new TextEncoder().encode('<html>'), 'image/png'));
  assert.ok(!html.ok && html.code === 'invalid_image');
  const big = await uploadProductImageCore(d, P1, fileOf(new Uint8Array(2 * 1024 * 1024 + 1)));
  assert.ok(!big.ok && big.code === 'invalid_image' && /2 MB/.test(big.message));
  const none = await uploadProductImageCore(d, P1, null);
  assert.ok(!none.ok && none.code === 'invalid_image');
  const text = await uploadProductImageCore(d, P1, 'not a file');
  assert.ok(!text.ok && text.code === 'invalid_image');

  repo.products.set(P1, product({ images: Array.from({ length: 8 }, (_, i) => `https://x/${i}.png`) }));
  const ninth = await uploadProductImageCore(d, P1, fileOf(JPEG));
  assert.ok(!ninth.ok && ninth.code === 'too_many_images');
  assert.equal(repo.uploads.size, 0);
});

test('uploadProductImage: if the product changed meanwhile, the new file is cleaned up', async () => {
  const repo = new FakeRepo();
  repo.products.set(P1, product());
  const realUpdate = repo.updateProduct.bind(repo);
  repo.updateProduct = async (id, patch) => realUpdate(id, patch, 'stale-timestamp');
  const res = await uploadProductImageCore(deps(repo).d, P1, fileOf(WEBP));
  assert.ok(!res.ok && res.code === 'conflict');
  assert.deepEqual(repo.removed, [`${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.webp`]);
});

test('uploadProductImage: storage failure → friendly server_error and logged', async () => {
  const repo = new FakeRepo();
  repo.products.set(P1, product());
  repo.failUpload = true;
  const { d, logs } = deps(repo);
  const res = await uploadProductImageCore(d, P1, fileOf(PNG));
  assert.ok(!res.ok && res.code === 'server_error');
  assert.equal(logs.length, 1);
  assert.deepEqual(repo.products.get(P1)!.images, []);
});

test('removeProductImage removes from the list and deletes our file only', async () => {
  const repo = new FakeRepo();
  const ours = `${BASE}/storage/v1/object/public/product-images/${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.jpg`;
  const outside = 'https://cdn.example.com/x.jpg';
  repo.products.set(P1, product({ images: [ours, outside] }));
  const { d } = deps(repo);
  const r1 = await removeProductImageCore(d, P1, outside);
  assert.ok(r1.ok);
  assert.deepEqual(repo.removed, [], 'outside URL: only unlinked, no file delete');
  const r2 = await removeProductImageCore(d, P1, ours);
  assert.ok(r2.ok && r2.data.images.length === 0);
  assert.deepEqual(repo.removed, [`${P1}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.jpg`]);
  const r3 = await removeProductImageCore(d, P1, ours);
  assert.ok(!r3.ok && r3.code === 'not_found');
});

test('reorderProductImages accepts only the same set of images', async () => {
  const repo = new FakeRepo();
  repo.products.set(P1, product({ images: ['https://x/a.png', 'https://x/b.png'] }));
  const { d } = deps(repo);
  const ok = await reorderProductImagesCore(d, P1, ['https://x/b.png', 'https://x/a.png']);
  assert.ok(ok.ok && ok.data.images[0] === 'https://x/b.png');
  for (const bad of [['https://x/b.png'], ['https://x/a.png', 'https://evil/c.png'], ['https://x/a.png', 'https://x/a.png'], 'nope']) {
    const r = await reorderProductImagesCore(d, P1, bad);
    assert.ok(!r.ok && r.code === 'invalid_input');
  }
});

// ------------------------------------------------------------------ orders
test('updateOrderStatus: paid → shipped → delivered', async () => {
  const repo = new FakeRepo();
  repo.orders.set(ORDER, 'paid');
  const { d, revalidated } = deps(repo);
  const a = await updateOrderStatusCore(d, ORDER, 'paid', 'shipped');
  assert.ok(a.ok && a.data.status === 'shipped');
  const b = await updateOrderStatusCore(d, ORDER, 'shipped', 'delivered');
  assert.ok(b.ok);
  assert.equal(repo.orders.get(ORDER), 'delivered');
  assert.deepEqual(revalidated, ['orders', 'orders']);
});

test('updateOrderStatus: skipped or backward steps and "paid" are refused without a DB call', async () => {
  const repo = new FakeRepo();
  repo.orders.set(ORDER, 'pending');
  const { d } = deps(repo);
  for (const [from, to] of [['pending', 'paid'], ['paid', 'delivered'], ['delivered', 'paid'], ['cancelled', 'paid'], ['shipped', 'cancelled'], ['paid', 'refunded']]) {
    const r = await updateOrderStatusCore(d, ORDER, from, to);
    assert.ok(!r.ok && r.code === 'invalid_status', `${from} → ${to}`);
  }
  assert.deepEqual(repo.writes, []);
});

test('updateOrderStatus: order moved by someone else → conflict; cancel paid → refund note', async () => {
  const repo = new FakeRepo();
  repo.orders.set(ORDER, 'shipped');
  const { d } = deps(repo);
  const r = await updateOrderStatusCore(d, ORDER, 'paid', 'shipped');
  assert.ok(!r.ok && r.code === 'conflict');
  repo.orders.set(ORDER, 'paid');
  const c = await updateOrderStatusCore(d, ORDER, 'paid', 'cancelled');
  assert.ok(c.ok && /Stripe dashboard/.test(c.message!));
  const bad = await updateOrderStatusCore(d, 'not-an-id', 'paid', 'shipped');
  assert.ok(!bad.ok && bad.code === 'not_found');
});

// ------------------------------------------------------------------ dashboard
test('dashboard: today, last 7 days, status counts with zeros, stock issues, low stock', async () => {
  const repo = new FakeRepo();
  repo.sales = [
    { day: '2026-12-09', orders: 2, revenueCents: 300000 },
    { day: '2026-12-10', orders: 0, revenueCents: 0 },
    { day: '2026-12-11', orders: 1, revenueCents: 99900 },
  ];
  repo.counts = [
    { status: 'paid', orders: 4, stockIssues: 1 },
    { status: 'shipped', orders: 2, stockIssues: 1 },
    { status: 'pending', orders: 3, stockIssues: 0 },
  ];
  repo.products.set(P1, product({ stock: 2 }));
  repo.products.set(P2, product({ id: P2, slug: 'b', stock: 50 }));
  const res = await getAdminDashboardCore(deps(repo).d, { days: 3 });
  assert.ok(res.ok);
  const x = res.data;
  assert.deepEqual(x.today, { orders: 1, revenueCents: 99900 });
  assert.deepEqual(x.lastDays, { days: 3, orders: 3, revenueCents: 399900 });
  assert.deepEqual(x.statusCounts, { pending: 3, paid: 4, shipped: 2, delivered: 0, cancelled: 0 });
  assert.equal(x.toShip, 4);
  assert.equal(x.stockIssues, 1, 'only paid orders still need checking');
  assert.deepEqual(x.lowStock.map((p) => p.id), [P1]);
});

test('dashboard: empty shop and DB error', async () => {
  const repo = new FakeRepo();
  const empty = await getAdminDashboardCore(deps(repo).d);
  assert.ok(empty.ok && empty.data.today.orders === 0 && empty.data.lastDays.days === 7);
  repo.orderCounts = async () => {
    throw new AdminError('server_error', 'Could not load order counts.');
  };
  const failed = await getAdminDashboardCore(deps(repo).d);
  assert.ok(!failed.ok && failed.code === 'server_error');
});

test('unexpected crash inside an action → generic server_error, no stack trace to the browser', async () => {
  const repo = new FakeRepo();
  repo.getProduct = async () => {
    throw new TypeError('secret internal detail');
  };
  const { d, logs } = deps(repo);
  const r = await deleteProductCore(d, P1);
  assert.ok(!r.ok && r.code === 'server_error');
  assert.ok(!r.ok && !r.message.includes('secret'));
  assert.deepEqual(logs, ['unexpected error']);
});
