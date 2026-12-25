// The REAL server action files (src/app/actions/cart.ts, auth.ts) and the confirm route, with
// their real wiring: cookies → Supabase client (publishable key + user's token) → REST/RPC/Auth.
// Supabase is faked via global fetch; next/headers, next/cache, next/navigation are small mocks.
// Run: npx tsx --conditions=react-server --experimental-test-module-mocks --test test/cart-actions.test.ts
import { before, mock, test } from 'node:test';
import assert from 'node:assert/strict';

const P1 = '11111111-1111-4111-8111-111111111111';
const PROJECT = 'http://supabase.test';
const revalidated: string[] = [];
const cookieWrites: string[] = [];
const requests: { method: string; path: string; apikey: string | null; auth: string | null; body?: string }[] = [];
let who: 'guest' | 'customer' = 'guest';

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

let cart: typeof import('../src/app/actions/cart');
let auth: typeof import('../src/app/actions/auth');
let confirmRoute: typeof import('../src/app/auth/confirm/route');

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const cartRows = () => [
  { product_id: P1, qty: 2, added_at: 't', product: { id: P1, slug: 'kidlat-65w', name: 'Kidlat 65W', brand: 'Kidlat', price_cents: 129900, compare_at_cents: null, stock: 4, images: [], is_active: true } },
];

before(async () => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: PROJECT,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'publishable-placeholder',
    SUPABASE_SECRET_KEY: 'secret-placeholder-must-not-be-used',
    NEXT_PUBLIC_SITE_URL: 'https://shop.test/',
  });
  mock.module('next/headers', {
    namedExports: {
      cookies: async () => ({
        getAll: () => (who === 'guest' ? [] : [{ name: 'sb-supabase-auth-token', value: sessionCookie('cust-1') }]),
        set: (name: string) => void cookieWrites.push(name),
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

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    assert.equal(url.origin, PROJECT, 'only talks to Supabase');
    const body = typeof init?.body === 'string' ? init.body : undefined;
    requests.push({ method: req.method, path: url.pathname + url.search, apikey: req.headers.get('apikey'), auth: req.headers.get('authorization'), body });
    if (url.pathname === '/auth/v1/user') {
      if (who === 'guest') return json({ code: 'no_authorization', message: 'no token' }, 401);
      return json({ id: 'cust-1', aud: 'authenticated', role: 'authenticated', email: 'c@test.local', app_metadata: {}, user_metadata: {}, created_at: 't' });
    }
    if (url.pathname === '/rest/v1/cart_items' && req.method === 'GET') return json(cartRows());
    if (url.pathname === '/rest/v1/rpc/cart_add_item') return json(2);
    if (url.pathname === '/rest/v1/rpc/cart_merge_guest') return json([{ product_id: P1, qty: 2, result: 'added' }]);
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
      const { password } = JSON.parse(body!);
      if (password !== 'right-password') return json({ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      const payload = Buffer.from(JSON.stringify({ sub: 'cust-1', exp: 4_000_000_000 })).toString('base64url');
      return json({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: 4_000_000_000, refresh_token: 'r', user: { id: 'cust-1', aud: 'authenticated', role: 'authenticated', email: 'c@test.local', app_metadata: {}, user_metadata: {}, created_at: 't' } });
    }
    if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
    if (url.pathname === '/auth/v1/verify') return json({ code: 'otp_expired', error_code: 'otp_expired', msg: 'expired' }, 403);
    return json({ message: `unexpected request in test: ${req.method} ${url.pathname}` }, 500);
  };

  cart = await import('../src/app/actions/cart');
  auth = await import('../src/app/actions/auth');
  confirmRoute = await import('../src/app/auth/confirm/route');
});

test('guest: every cart action → login_required, no cart request at all', async () => {
  who = 'guest';
  requests.length = 0;
  revalidated.length = 0;
  const results = [
    await cart.getCart(),
    await cart.addToCart(P1, 1),
    await cart.updateCartItem(P1, 2),
    await cart.removeFromCart(P1),
    await cart.clearCart(),
    await cart.mergeGuestCart([{ productId: P1, qty: 1 }]),
  ];
  for (const r of results) assert.ok(!r.ok && r.code === 'login_required', JSON.stringify(r));
  assert.deepEqual(requests.filter((r) => r.path.startsWith('/rest/')), []);
  assert.deepEqual(revalidated, []);
});

test('customer: add + merge go through with the USER token (never the secret key)', async () => {
  who = 'customer';
  requests.length = 0;
  revalidated.length = 0;
  const added = await cart.addToCart(P1, 1);
  assert.ok(added.ok, JSON.stringify(added));
  assert.equal(added.data.subtotalCents, 2 * 129900);
  assert.deepEqual(added.data.checkoutLines, [{ productId: P1, qty: 2 }]);

  const merged = await cart.mergeGuestCart([{ productId: P1, qty: 2 }, { productId: 'junk', qty: 1 } as never]);
  assert.ok(merged.ok, JSON.stringify(merged));
  assert.equal(merged.data.dropped, 1);

  const rpc = requests.filter((r) => r.path.startsWith('/rest/v1/rpc/'));
  assert.deepEqual(rpc.map((r) => r.path), ['/rest/v1/rpc/cart_add_item', '/rest/v1/rpc/cart_merge_guest']);
  assert.deepEqual(JSON.parse(rpc[1].body!), { p_items: [{ product_id: P1, qty: 2 }] });
  const list = requests.find((r) => r.path.startsWith('/rest/v1/cart_items'));
  assert.match(list!.path, /user_id=eq\.cust-1/);
  for (const r of requests) {
    assert.equal(r.apikey, 'publishable-placeholder');
    assert.match(r.auth ?? '', /^Bearer eyJ/);
  }
  assert.deepEqual(revalidated, ['/cart|', '/cart|']);
});

test('signIn action: wrong password → friendly error; right password → safe next + session cookie', async () => {
  who = 'guest';
  revalidated.length = 0;
  cookieWrites.length = 0;
  const f = (pw: string, next: string) => {
    const fd = new FormData();
    fd.set('email', 'c@test.local');
    fd.set('password', pw);
    fd.set('next', next);
    return fd;
  };
  const bad = await auth.signIn(null, f('nope', '/cart'));
  assert.ok(!bad.ok && bad.code === 'invalid_credentials' && bad.message === 'Wrong email or password.', JSON.stringify(bad));
  assert.deepEqual(revalidated, []);

  const good = await auth.signIn(null, f('right-password', '//evil.com'));
  assert.deepEqual(good, { ok: true, data: { next: '/' } });
  assert.ok(cookieWrites.some((n) => n.startsWith('sb-')), 'session cookie written');
  assert.deepEqual(revalidated, ['/|layout']);
});

test('signOut action: clears and redirects home', async () => {
  who = 'customer';
  await assert.rejects(auth.signOut(), /redirect:\/$/);
});

test('confirm route: expired link → /login?error=confirm_failed, no-store', async () => {
  who = 'guest';
  const res = await confirmRoute.GET(new Request('https://shop.test/auth/confirm?token_hash=abc&type=email&next=%2Fcart') as never);
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), 'https://shop.test/login?error=confirm_failed');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.ok(requests.some((r) => r.path.startsWith('/auth/v1/verify')));
});
