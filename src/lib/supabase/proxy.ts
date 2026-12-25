/**
 * Keeps the Supabase login fresh on every request (called from src/proxy.ts).
 * Server Components cannot write cookies, so an expired access token is refreshed here,
 * before the page renders. Without this, users get "logged out" after about an hour.
 *
 * Reads env directly (no 'server-only' import) because the proxy is its own bundle.
 */
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '../../types/db';

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response; // not set up yet: let pages show their own error

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  // Do not put code between createServerClient and this call. getClaims() verifies the token
  // and refreshes it when needed. Page access rules stay in the pages and actions (not here).
  try {
    await supabase.auth.getClaims();
  } catch {
    // Supabase down: let the request through; pages treat the user as logged out.
  }
  return response;
}
