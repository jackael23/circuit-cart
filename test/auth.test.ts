// Login / sign up / logout / email confirm logic with a fake Supabase Auth.
// Run: npx tsx --test test/auth.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmEmailCore, safeNextPath, signInCore, signOutCore, signUpCore, type AuthApi } from '../src/lib/auth/core';

type Err = { code?: string; status?: number; message?: string } | null;

function fakeApi(over: Partial<{ signIn: Err; signUp: Err; hasSession: boolean; signOut: Err | 'throw'; otp: Err; code: Err }> = {}) {
  const calls: { fn: string; arg?: unknown }[] = [];
  const api: AuthApi = {
    async signInWithPassword(c) {
      calls.push({ fn: 'signIn', arg: c });
      return { error: over.signIn ?? null };
    },
    async signUp(c) {
      calls.push({ fn: 'signUp', arg: c });
      return { hasSession: over.hasSession ?? false, error: over.signUp ?? null };
    },
    async signOut() {
      calls.push({ fn: 'signOut' });
      if (over.signOut === 'throw') throw new Error('down');
      return { error: (over.signOut as Err) ?? null };
    },
    async verifyOtp(p) {
      calls.push({ fn: 'verifyOtp', arg: p });
      return { error: over.otp ?? null };
    },
    async exchangeCodeForSession(code) {
      calls.push({ fn: 'exchange', arg: code });
      return { error: over.code ?? null };
    },
  };
  return { api, calls };
}

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const quiet = () => {};

test('safeNextPath: only paths on this site', () => {
  const ok: [unknown, string][] = [
    ['/cart', '/cart'],
    ['/products?category=audio&page=2', '/products?category=audio&page=2'],
    ['/admin/orders#top', '/admin/orders#top'],
    ['  /cart  ', '/cart'],
    ['/%2F%2Fevil.com', '/%2F%2Fevil.com'], // stays a path on our site
  ];
  for (const [input, want] of ok) assert.equal(safeNextPath(input), want, String(input));
  const bad: unknown[] = [
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    'javascript:alert(1)',
    'evil.com',
    '/\tevil',
    '/cart\nSet-Cookie: x',
    '',
    null,
    123,
    '/' + 'a'.repeat(600),
    '/login',
    '/login?next=/x',
    '/signup',
    '/auth/confirm?code=1',
  ];
  for (const input of bad) assert.equal(safeNextPath(input), '/', JSON.stringify(input));
  assert.equal(safeNextPath('//x', '/account'), '/account');
  assert.equal(safeNextPath('/loginhelp'), '/loginhelp', 'only the exact auth pages are blocked');
});

test('sign in: success returns a safe next path', async () => {
  const { api, calls } = fakeApi();
  const r = await signInCore(api, form({ email: '  jack@example.com ', password: 'secret-pass', next: '/cart' }), quiet);
  assert.deepEqual(r, { ok: true, data: { next: '/cart' } });
  assert.deepEqual(calls, [{ fn: 'signIn', arg: { email: 'jack@example.com', password: 'secret-pass' } }]);
  const evil = await signInCore(api, form({ email: 'jack@example.com', password: 'x', next: 'https://evil.com' }), quiet);
  assert.ok(evil.ok && evil.data.next === '/');
});

test('sign in: empty/invalid fields → invalid_input with field errors, Supabase not called', async () => {
  const { api, calls } = fakeApi();
  const r = await signInCore(api, form({ email: 'nope', password: '' }), quiet);
  assert.ok(!r.ok && r.code === 'invalid_input');
  assert.ok(r.fieldErrors?.email && r.fieldErrors?.password);
  const r2 = await signInCore(api, new FormData(), quiet);
  assert.ok(!r2.ok && r2.fieldErrors?.email === 'Enter your email.');
  assert.deepEqual(calls, []);
});

test('sign in: Supabase errors → friendly codes, same message for unknown email and wrong password', async () => {
  const cases: [Err, string][] = [
    [{ code: 'invalid_credentials', status: 400 }, 'invalid_credentials'],
    [{ status: 400, message: 'Invalid login credentials' }, 'invalid_credentials'],
    [{ code: 'email_not_confirmed', status: 400 }, 'email_not_confirmed'],
    [{ code: 'over_request_rate_limit', status: 429 }, 'rate_limited'],
    [{ status: 429 }, 'rate_limited'],
    [{ status: 500, message: 'db down' }, 'server_error'],
  ];
  for (const [err, code] of cases) {
    const { api } = fakeApi({ signIn: err });
    const r = await signInCore(api, form({ email: 'a@b.co', password: 'whatever1' }), quiet);
    assert.ok(!r.ok && r.code === code, `${JSON.stringify(err)} → ${JSON.stringify(r)}`);
    assert.ok(!JSON.stringify(r).includes('whatever1'), 'password never echoed');
  }
});

test('sign in: Supabase throws → server_error, logged without the password', async () => {
  const logs: unknown[] = [];
  const api = { ...fakeApi().api, signInWithPassword: async () => { throw new Error('fetch failed'); } } as AuthApi;
  const r = await signInCore(api, form({ email: 'a@b.co', password: 'pw-123456' }), (m, e) => void logs.push([m, String(e)]));
  assert.ok(!r.ok && r.code === 'server_error');
  assert.ok(!JSON.stringify(logs).includes('pw-123456'));
});

test('sign up: sends name + confirm link with next; needs email confirmation by default', async () => {
  const { api, calls } = fakeApi();
  const r = await signUpCore(
    api,
    form({ fullName: '  Juan   Dela Cruz ', email: 'juan@example.com', password: 'longenough1', confirmPassword: 'longenough1', next: '/cart' }),
    'https://shop.test',
    quiet,
  );
  assert.ok(r.ok);
  assert.deepEqual(r.data, { next: '/cart', needsEmailConfirmation: true });
  assert.match(r.message!, /Check your email/);
  assert.deepEqual(calls[0].arg, {
    email: 'juan@example.com',
    password: 'longenough1',
    options: { data: { full_name: 'Juan Dela Cruz' }, emailRedirectTo: 'https://shop.test/auth/confirm?next=%2Fcart' },
  });
});

test('sign up: session right away (confirm email turned off) → logged in', async () => {
  const { api } = fakeApi({ hasSession: true });
  const r = await signUpCore(api, form({ email: 'a@b.co', password: 'longenough1' }), 'https://shop.test', quiet);
  assert.ok(r.ok && r.data.needsEmailConfirmation === false && r.message === undefined);
});

test('sign up: field checks (short/long password, mismatch, long name, bad email)', async () => {
  const { api, calls } = fakeApi();
  const r = await signUpCore(
    api,
    form({ fullName: 'x'.repeat(121), email: 'bad', password: 'short', confirmPassword: 'other' }),
    'https://shop.test',
    quiet,
  );
  assert.ok(!r.ok && r.code === 'invalid_input');
  assert.deepEqual(Object.keys(r.fieldErrors!).sort(), ['confirmPassword', 'email', 'fullName', 'password']);
  const long = await signUpCore(api, form({ email: 'a@b.co', password: 'x'.repeat(73) }), 'https://shop.test', quiet);
  assert.ok(!long.ok && /At most 72/.test(long.fieldErrors!.password!));
  const spaces = await signUpCore(api, form({ email: 'a@b.co', password: '         ' }), 'https://shop.test', quiet);
  assert.ok(!spaces.ok && spaces.fieldErrors?.password);
  assert.deepEqual(calls, []);
});

test('sign up: existing account / weak password / rate limit → friendly errors', async () => {
  const f = () => form({ email: 'a@b.co', password: 'longenough1' });
  const exists = await signUpCore(fakeApi({ signUp: { code: 'user_already_exists', status: 422 } }).api, f(), 'https://s', quiet);
  assert.ok(!exists.ok && exists.code === 'account_exists' && /log in instead/.test(exists.message));
  const weak = await signUpCore(fakeApi({ signUp: { code: 'weak_password', status: 422 } }).api, f(), 'https://s', quiet);
  assert.ok(!weak.ok && weak.code === 'weak_password' && weak.fieldErrors?.password);
  const rate = await signUpCore(fakeApi({ signUp: { code: 'over_email_send_rate_limit', status: 429 } }).api, f(), 'https://s', quiet);
  assert.ok(!rate.ok && rate.code === 'rate_limited');
});

test('sign out: always ok (cookies cleared either way)', async () => {
  assert.deepEqual(await signOutCore(fakeApi().api, quiet), { ok: true, data: null });
  assert.deepEqual(await signOutCore(fakeApi({ signOut: { status: 500 } }).api, quiet), { ok: true, data: null });
  assert.deepEqual(await signOutCore(fakeApi({ signOut: 'throw' }).api, quiet), { ok: true, data: null });
});

test('email confirm: token_hash link, code link, bad/failed links, unsafe next', async () => {
  const p = (s: string) => new URLSearchParams(s);
  const a = fakeApi();
  assert.equal(await confirmEmailCore(a.api, p('token_hash=abc&type=email&next=%2Fcart'), quiet), '/cart');
  assert.deepEqual(a.calls[0], { fn: 'verifyOtp', arg: { type: 'email', token_hash: 'abc' } });
  const b = fakeApi();
  assert.equal(await confirmEmailCore(b.api, p('code=xyz&next=https://evil.com'), quiet), '/');
  assert.deepEqual(b.calls[0], { fn: 'exchange', arg: 'xyz' });

  const fail = '/login?error=confirm_failed';
  assert.equal(await confirmEmailCore(fakeApi().api, p(''), quiet), fail);
  assert.equal(await confirmEmailCore(fakeApi().api, p('token_hash=abc&type=hacker'), quiet), fail);
  assert.equal(await confirmEmailCore(fakeApi({ otp: { code: 'otp_expired', status: 403 } }).api, p('token_hash=abc&type=signup'), quiet), fail);
  assert.equal(await confirmEmailCore(fakeApi({ code: { status: 400 } }).api, p('code=old'), quiet), fail);
});
