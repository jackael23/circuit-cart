/**
 * The signed-in user, VERIFIED with Supabase Auth (getUser), for server actions.
 * getSession() alone would trust whatever is in the cookie, so it is not used for decisions.
 * Fails closed: any error or odd reply = not logged in.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/db';

export type SignedInUser = { id: string; email: string | null };

export async function verifiedUser(db: SupabaseClient<Database>): Promise<SignedInUser | null> {
  try {
    const { data, error } = await db.auth.getUser();
    const id = data?.user?.id;
    if (error || typeof id !== 'string' || id.length === 0) return null;
    return { id, email: data.user?.email ?? null };
  } catch {
    return null;
  }
}
