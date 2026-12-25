/**
 * Supabase client with the SECRET (service role) key. Bypasses RLS.
 * Only for checkout and the Stripe webhook. Never import this from a Client Component
 * ('server-only' makes the build fail if someone does).
 */
import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../types/db';
import { supabaseSecretKey, supabaseUrl } from '../env';

let admin: ReturnType<typeof createClient<Database>> | undefined;

export function createAdminClient() {
  admin ??= createClient<Database>(supabaseUrl(), supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
