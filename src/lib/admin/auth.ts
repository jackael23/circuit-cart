/**
 * Admin role check, done on the server for EVERY admin action and page.
 *
 * Why not only in the /admin layout: a server action is a public POST endpoint. Anyone can call
 * it without opening the page, so each action checks again. RLS in the database is the last wall
 * (admin actions use the signed-in user's client, never the secret key).
 *
 * Fails closed: if the role cannot be read, the user is treated as not an admin.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, UserRole } from '../../types/db';
import { AdminError, type AdminUser } from './types';

export interface AdminAuth {
  /** The signed-in user, verified with Supabase Auth (not just read from the cookie). */
  currentUser(): Promise<AdminUser | null>;
  /** Role from public.profiles, or null if it cannot be read. */
  roleOf(userId: string): Promise<UserRole | null>;
}

export async function requireAdmin(auth: AdminAuth): Promise<AdminUser> {
  let user: AdminUser | null;
  try {
    user = await auth.currentUser();
  } catch {
    user = null;
  }
  if (!user) throw new AdminError('login_required', 'Please log in as an admin.');

  let role: UserRole | null;
  try {
    role = await auth.roleOf(user.id);
  } catch {
    role = null;
  }
  if (role !== 'admin') throw new AdminError('forbidden', 'You do not have access to the admin area.');
  return user;
}

export function supabaseAdminAuth(db: SupabaseClient<Database>): AdminAuth {
  return {
    async currentUser() {
      // getUser() asks Supabase Auth to verify the token. getSession() alone would trust the cookie.
      const { data, error } = await db.auth.getUser();
      const id = data?.user?.id;
      if (error || typeof id !== 'string' || id.length === 0) return null; // odd reply = not logged in
      return { id, email: data.user?.email ?? null };
    },
    async roleOf(userId) {
      const { data, error } = await db.from('profiles').select('role').eq('id', userId).maybeSingle();
      if (error || !data) return null;
      return data.role === 'admin' || data.role === 'customer' ? data.role : null;
    },
  };
}
