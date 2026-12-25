/**
 * Login / sign up / logout logic (M3), Supabase Auth with email + password.
 * Kept free of Next.js so it can be tested with a fake auth API. Wiring: src/app/actions/auth.ts.
 *
 * Rules:
 *  - `next` (where to go after login) must be a path on THIS site: no open redirects.
 *  - Error messages do not tell whether an email has an account.
 *  - Passwords are never logged or returned.
 */

export type AuthErrorCode =
  | 'invalid_input' // see fieldErrors
  | 'invalid_credentials' // wrong email or password
  | 'email_not_confirmed'
  | 'account_exists'
  | 'weak_password'
  | 'rate_limited'
  | 'server_error';

export type AuthFieldErrors = Partial<Record<'email' | 'password' | 'confirmPassword' | 'fullName', string>>;

export type AuthResult<T> =
  | { ok: true; data: T; message?: string }
  | { ok: false; code: AuthErrorCode; message: string; fieldErrors?: AuthFieldErrors };

type AuthApiError = { code?: string; status?: number; message?: string } | null;

/** The few Supabase Auth calls we use (supabase.auth fits through supabaseAuthApi in server code). */
export interface AuthApi {
  signInWithPassword(c: { email: string; password: string }): Promise<{ error: AuthApiError }>;
  signUp(c: {
    email: string;
    password: string;
    options: { data: { full_name?: string }; emailRedirectTo: string };
  }): Promise<{ hasSession: boolean; error: AuthApiError }>;
  signOut(): Promise<{ error: AuthApiError }>;
  verifyOtp(p: { type: EmailOtpType; token_hash: string }): Promise<{ error: AuthApiError }>;
  exchangeCodeForSession(code: string): Promise<{ error: AuthApiError }>;
}

export type EmailOtpType = 'signup' | 'invite' | 'magiclink' | 'recovery' | 'email_change' | 'email';
const OTP_TYPES: readonly EmailOtpType[] = ['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email'];

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72; // bcrypt limit
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// --- next path -----------------------------------------------------------------

const BASE = 'http://site.invalid';
const AUTH_PAGES = ['/login', '/signup', '/auth/'];

/**
 * `?next=` from the URL or a form → a safe path on this site, or the fallback.
 * Blocks "//evil.com", "/\evil.com", "https://...", control characters, and loops back to auth pages.
 */
export function safeNextPath(raw: unknown, fallback = '/'): string {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  if (s.length === 0 || s.length > 512) return fallback;
  if (!s.startsWith('/') || s.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(s)) return fallback;
  try {
    const u = new URL(s, BASE);
    if (u.origin !== BASE) return fallback;
    const path = u.pathname + u.search + u.hash;
    if (AUTH_PAGES.some((p) => u.pathname === p || u.pathname.startsWith(p.endsWith('/') ? p : `${p}/`))) return fallback;
    return path;
  } catch {
    return fallback;
  }
}

// --- helpers -------------------------------------------------------------------

function field(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === 'string' ? v : '';
}

function fromAuthError(error: NonNullable<AuthApiError>, action: 'login' | 'signup'): AuthResult<never> {
  const code = error.code ?? '';
  if (error.status === 429 || code.startsWith('over_') || code === 'too_many_requests') {
    return { ok: false, code: 'rate_limited', message: 'Too many tries. Please wait a minute and try again.' };
  }
  if (code === 'invalid_credentials') {
    return { ok: false, code: 'invalid_credentials', message: 'Wrong email or password.' };
  }
  if (code === 'email_not_confirmed') {
    return { ok: false, code: 'email_not_confirmed', message: 'Please confirm your email first. Check your inbox for the link.' };
  }
  if (code === 'weak_password') {
    return {
      ok: false,
      code: 'weak_password',
      message: 'Please choose a stronger password.',
      fieldErrors: { password: 'Too easy to guess. Use a longer password with letters and numbers.' },
    };
  }
  if (code === 'user_already_exists' || code === 'email_exists') {
    return { ok: false, code: 'account_exists', message: 'Could not create the account. If you already have one, log in instead.' };
  }
  if (action === 'login' && error.status === 400) {
    return { ok: false, code: 'invalid_credentials', message: 'Wrong email or password.' };
  }
  return { ok: false, code: 'server_error', message: 'Something went wrong. Please try again.' };
}

function invalid(fieldErrors: AuthFieldErrors): AuthResult<never> {
  return { ok: false, code: 'invalid_input', message: 'Please fix the highlighted fields.', fieldErrors };
}

function readEmail(form: FormData, errors: AuthFieldErrors): string {
  const email = field(form, 'email').trim();
  if (!email) errors.email = 'Enter your email.';
  else if (email.length > 254 || !EMAIL.test(email)) errors.email = 'Enter a valid email.';
  return email;
}

type Log = (msg: string, err?: unknown) => void;
const defaultLog: Log = (msg, err) => console.error(`[auth] ${msg}`, err ?? '');

// --- actions -------------------------------------------------------------------

/** Form fields: email, password, next (optional). */
export async function signInCore(api: AuthApi, form: FormData, log: Log = defaultLog): Promise<AuthResult<{ next: string }>> {
  const errors: AuthFieldErrors = {};
  const email = readEmail(form, errors);
  const password = field(form, 'password');
  if (!password) errors.password = 'Enter your password.';
  else if (password.length > PASSWORD_MAX) errors.password = 'Wrong email or password.';
  if (Object.keys(errors).length) return invalid(errors);

  try {
    const { error } = await api.signInWithPassword({ email, password });
    if (error) {
      const res = fromAuthError(error, 'login');
      if (res.ok === false && res.code === 'server_error') log('sign in failed', { code: error.code, status: error.status });
      return res;
    }
  } catch (err) {
    log('sign in threw', err);
    return { ok: false, code: 'server_error', message: 'Something went wrong. Please try again.' };
  }
  return { ok: true, data: { next: safeNextPath(field(form, 'next')) } };
}

/**
 * Form fields: fullName (optional), email, password, confirmPassword (optional; checked when sent), next.
 * When Supabase asks for email confirmation (the default), there is no session yet:
 * data.needsEmailConfirmation = true → show "Check your email".
 */
export async function signUpCore(
  api: AuthApi,
  form: FormData,
  siteUrl: string,
  log: Log = defaultLog,
): Promise<AuthResult<{ next: string; needsEmailConfirmation: boolean }>> {
  const errors: AuthFieldErrors = {};
  const fullName = field(form, 'fullName').trim().replace(/\s+/g, ' ');
  if (fullName.length > 120) errors.fullName = 'Max 120 characters.';
  const email = readEmail(form, errors);
  const password = field(form, 'password');
  if (password.length < PASSWORD_MIN) errors.password = `At least ${PASSWORD_MIN} characters.`;
  else if (password.length > PASSWORD_MAX) errors.password = `At most ${PASSWORD_MAX} characters.`;
  else if (password.trim().length === 0) errors.password = 'Spaces only is not a password.';
  if (form.has('confirmPassword') && field(form, 'confirmPassword') !== password) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  if (Object.keys(errors).length) return invalid(errors);

  const next = safeNextPath(field(form, 'next'));
  try {
    const { hasSession, error } = await api.signUp({
      email,
      password,
      options: {
        data: fullName ? { full_name: fullName } : {},
        emailRedirectTo: `${siteUrl}/auth/confirm?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) {
      const res = fromAuthError(error, 'signup');
      if (res.ok === false && res.code === 'server_error') log('sign up failed', { code: error.code, status: error.status });
      return res;
    }
    return hasSession
      ? { ok: true, data: { next, needsEmailConfirmation: false } }
      : {
          ok: true,
          data: { next, needsEmailConfirmation: true },
          message: 'Check your email for a link to finish signing up.',
        };
  } catch (err) {
    log('sign up threw', err);
    return { ok: false, code: 'server_error', message: 'Something went wrong. Please try again.' };
  }
}

export async function signOutCore(api: AuthApi, log: Log = defaultLog): Promise<AuthResult<null>> {
  try {
    const { error } = await api.signOut();
    if (error) log('sign out failed', { code: error.code, status: error.status });
  } catch (err) {
    log('sign out threw', err);
  }
  return { ok: true, data: null }; // cookies are cleared either way
}

/**
 * The link in the confirmation email → /auth/confirm. Supports both link styles:
 *   ?token_hash=...&type=signup&next=/cart   (recommended email template)
 *   ?code=...&next=/cart                     (default Supabase link, PKCE; same browser only)
 * Returns the path to redirect to.
 */
export async function confirmEmailCore(api: AuthApi, params: URLSearchParams, log: Log = defaultLog): Promise<string> {
  const next = safeNextPath(params.get('next'));
  const failed = '/login?error=confirm_failed';
  try {
    const tokenHash = params.get('token_hash');
    const type = params.get('type') as EmailOtpType | null;
    const code = params.get('code');
    let error: AuthApiError = null;
    if (tokenHash && type && OTP_TYPES.includes(type) && tokenHash.length <= 512) {
      ({ error } = await api.verifyOtp({ type, token_hash: tokenHash }));
    } else if (code && code.length <= 512) {
      ({ error } = await api.exchangeCodeForSession(code));
    } else {
      return failed;
    }
    if (error) {
      log('email confirm failed', { code: error.code, status: error.status });
      return failed;
    }
    return next;
  } catch (err) {
    log('email confirm threw', err);
    return failed;
  }
}
