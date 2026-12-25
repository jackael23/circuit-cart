// The REAL server actions file (src/app/actions/admin.ts) with its real wiring:
// cookies → Supabase client (publishable key + user's token) → role check → REST/storage.
// Supabase is faked via global fetch; next/headers and next/cache are replaced by small mocks.
// Run: npx tsx --conditions=react-server --experimental-test-module-mocks --test test/admin-actions.test.ts
import { before, mock, test } from 'node:test';
import assert from 'node:assert/strict';

const P1 = '11111111-1111-4111-8111-111111111111';
const ORDER = '33333333-3333-4333-8333-333333333333';
const PROJECT = 'http://supabase.test';
const revalidated: string[] = [];
const requests: { method: string; path: string; apikey: string | null; auth: string | null; body?: string }[] = [];
let who: 'guest' | 'customer' | 'admin' = 'guest';

// A Supabase session cookie, the way @supabase/ssr stores it (base64 JSON). Token value is a dummy.
function sessionCookie(userId: string) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: 4_000_000_000, role: 'authenticated' })).toString('base64url');
  const session = {
    access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`,
    refresh_token: 'refresh-dummy',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 4_000_000_000,
    user: { id: userId, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: 't' },
  };
  return 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
}

let actions: typeof import('../src/app/actions/admin');

before(async () => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: PROJECT,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'publishable-placeholder',
    SUPABASE_SECRET_KEY: 'secret-placeholder-must-not-be-used',
  });

  mock.module('next/headers', {
    namedExports: {
      cookies: async () => ({
        getAll: () => (who === 'guest' ? [] : [{ name: 'sb-supabase-auth-token', value: sessionCookie(who === 'admin' ? 'admin-1' : 'cust-1') }]),
        set: () => {},
      }),
    },
  });
  mock.module('next/cache', { namedExports: { revalidatePath: (p: string, t?: string) => void revalidated.push(`${p}|${t ?? ''}`) } });
  mock.module('next/navigation', {
    namedExports: {
      redirect: (u: string) => {
        throw new Error(`redirect:${u}`);
      },
      notFound: () => {
        throw new Error('notFound');
      },
    },
  });

  mock.module('next/link', { defaultExport: () => null }); // a Client Component: Next's bundler handles it in the app

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    assert.equal(url.origin, PROJECT, 'only talks to Supabase');
    requests.push({
      method: req.method,
      path: url.pathname + url.search,
      apikey: req.headers.get('apikey'),
      auth: req.headers.get('authorization'),
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (url.pathname === '/auth/v1/user') {
      const id = who === 'admin' ? 'admin-1' : 'cust-1';
      return json({ id, aud: 'authenticated', role: 'authenticated', email: `${id}@test.local`, app_metadata: {}, user_metadata: {}, created_at: 't' });
    }
    if (url.pathname === '/rest/v1/profiles') return json({ role: who === 'admin' ? 'admin' : 'customer' });
    if (url.pathname === '/rest/v1/orders' && req.method === 'PATCH') return json([{ id: ORDER }]);
    if (url.pathname === '/rest/v1/products' && req.method === 'POST') {
      return json({ id: P1, slug: 'kidlat-mini', name: 'Kidlat Mini', brand: 'Kidlat', description: '', specs: {}, price_cents: 49900, compare_at_cents: null, stock: 5, category_id: 2, images: [], is_active: true, is_featured: false, created_at: 't', updated_at: 't' }, 201);
    }
    return json({ message: 'unexpected request in test' }, 500);
  };

  actions = await import('../src/app/actions/admin');
});

const form = () => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: 'Kidlat Mini', brand: 'Kidlat', price: '499', stock: '5', categoryId: '2', isActive: 'on' })) f.set(k, v);
  return f;
};

test('guest: every action → login_required, no database request', async () => {
  who = 'guest';
  requests.length = 0;
  const results = [
    await actions.createProduct(null, form()),
    await actions.updateOrderStatus(ORDER, 'paid', 'shipped'),
    await actions.deleteProduct(P1),
    await actions.setProductActive(P1, false),
  ];
  for (const r of results) assert.ok(!r.ok && r.code === 'login_required', JSON.stringify(r));
  assert.deepEqual(requests.filter((r) => r.path.startsWith('/rest/') || r.path.startsWith('/storage/')), []);
});

test('customer: role check stops every action after reading the role', async () => {
  who = 'customer';
  requests.length = 0;
  const r1 = await actions.createProduct(null, form());
  const r2 = await actions.updateOrderStatus(ORDER, 'paid', 'shipped');
  const f = new FormData();
  f.set('image', new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]));
  const r3 = await actions.uploadProductImage(P1, null, f);
  for (const r of [r1, r2, r3]) assert.ok(!r.ok && r.code === 'forbidden', JSON.stringify(r));
  const writes = requests.filter((r) => r.method !== 'GET');
  assert.deepEqual(writes, [], 'nothing written');
  assert.deepEqual(revalidated, []);
});

test('admin: create product + ship order go through with the USER token (never the secret key)', async () => {
  who = 'admin';
  requests.length = 0;
  const created = await actions.createProduct(null, form());
  assert.ok(created.ok, JSON.stringify(created));
  const shipped = await actions.updateOrderStatus(ORDER, 'paid', 'shipped');
  assert.ok(shipped.ok, JSON.stringify(shipped));

  const post = requests.find((r) => r.method === 'POST' && r.path.startsWith('/rest/v1/products'));
  assert.ok(post);
  assert.equal(JSON.parse(post.body!).price_cents, 49900);
  const patch = requests.find((r) => r.method === 'PATCH');
  assert.deepEqual(JSON.parse(patch!.body!), { status: 'shipped' });
  for (const r of requests) {
    assert.equal(r.apikey, 'publishable-placeholder');
    assert.notEqual(r.auth, 'Bearer secret-placeholder-must-not-be-used');
    assert.match(r.auth ?? '', /^Bearer eyJ/);
  }
  assert.deepEqual(revalidated, ['/|layout', '/admin|layout']);
});

test('admin layout guard: guest → /login, customer → 404, admin → renders', async () => {
  const { default: AdminLayout } = await import('../src/app/admin/layout');
  who = 'guest';
  await assert.rejects(AdminLayout({ children: 'x' }), /redirect:\/login\?next=%2Fadmin/);
  who = 'customer';
  await assert.rejects(AdminLayout({ children: 'x' }), /notFound/);
  who = 'admin';
  assert.ok(await AdminLayout({ children: 'x' }));
});
