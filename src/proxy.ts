/**
 * Next.js 16 proxy (was "middleware" before Next 16): refreshes the Supabase session cookie.
 * Mira: if the M0 scaffold already has src/middleware.ts or src/proxy.ts, keep only one and
 * call updateSession() from it.
 */
import type { NextRequest } from 'next/server';
import { updateSession } from './lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Everything except static files and images. The Stripe webhook does not need a session.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/stripe/webhook|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
