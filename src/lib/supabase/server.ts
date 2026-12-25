/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Acts as the signed-in user (cookies), so RLS applies. Use this for normal reads.
 *
 * Mira: if the M0 scaffold already has src/lib/supabase/server.ts, keep one of them
 * (same shape: `await createClient()`).
 */
import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from '../../types/db';
import { supabasePublicKey, supabaseUrl } from '../env';

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(supabaseUrl(), supabasePublicKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are read-only there. The middleware refreshes them.
        }
      },
    },
  });
}
