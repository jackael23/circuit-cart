/**
 * Next.js wiring for auth: Supabase Auth (cookies) → the small AuthApi in core.ts.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/db';
import { createClient } from '../supabase/server';
import type { AuthApi } from './core';

const plain = (e: { code?: string; status?: number; message?: string } | null) =>
  e ? { code: e.code, status: e.status, message: e.message } : null;

export function supabaseAuthApi(db: SupabaseClient<Database>): AuthApi {
  return {
    async signInWithPassword(c) {
      const { error } = await db.auth.signInWithPassword(c);
      return { error: plain(error) };
    },
    async signUp(c) {
      const { data, error } = await db.auth.signUp(c);
      return { hasSession: !!data?.session, error: plain(error) };
    },
    async signOut() {
      const { error } = await db.auth.signOut();
      return { error: plain(error) };
    },
    async verifyOtp(p) {
      const { error } = await db.auth.verifyOtp(p);
      return { error: plain(error) };
    },
    async exchangeCodeForSession(code) {
      const { error } = await db.auth.exchangeCodeForSession(code);
      return { error: plain(error) };
    },
  };
}

export async function createAuthApi(): Promise<AuthApi> {
  return supabaseAuthApi(await createClient());
}
