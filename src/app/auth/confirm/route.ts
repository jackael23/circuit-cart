/**
 * GET /auth/confirm — the link in the sign-up confirmation email lands here.
 * Verifies the token, sets the session cookies, then redirects to `next` (a path on this site only).
 * On failure: /login?error=confirm_failed (the login page can say "Link expired, log in or sign up again").
 *
 * Supabase setup (Mira): Authentication → URL Configuration → Redirect URLs, add
 *   http://localhost:3000/auth/confirm**  and  https://<site>/auth/confirm**
 * Recommended "Confirm signup" email template link (works even if opened in another browser):
 *   {{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email
 * ({{ .RedirectTo }} is already https://<site>/auth/confirm?next=/... from signUp.)
 * The default template link (?code=...) also works, but only in the same browser.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { confirmEmailCore } from '../../../lib/auth/core';
import { createAuthApi } from '../../../lib/auth/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const path = await confirmEmailCore(await createAuthApi(), new URL(request.url).searchParams);
  return NextResponse.redirect(new URL(path, request.url), { headers: { 'Cache-Control': 'no-store' } });
}
