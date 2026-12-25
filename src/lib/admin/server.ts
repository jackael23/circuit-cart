/**
 * Next.js wiring for the admin area: the real dependencies, plus helpers for admin PAGES.
 *
 * Mira (UI): in any page under src/app/admin/ (Server Component):
 *
 *   import { requireAdminPage, loadAdminDashboard } from '@/lib/admin/server';
 *   export default async function AdminHome() {
 *     const dash = await loadAdminDashboard();        // also checks the role
 *     return <Dashboard data={dash} />;
 *   }
 *
 * For lists and single records use the functions in src/lib/queries.ts with `await createClient()`
 * (listAllOrders, getOrder, listProducts...). RLS lets an admin see everything.
 */
import 'server-only';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '../supabase/server';
import { supabaseUrl } from '../env';
import { requireAdmin, supabaseAdminAuth } from './auth';
import { getAdminDashboardCore } from './orders';
import { supabaseAdminRepo } from './repo';
import type { AdminDeps } from './run';
import { AdminError, type AdminDashboard, type AdminUser } from './types';

/** Uses the signed-in user's client (RLS on). Never the secret key. */
export async function createAdminDeps(): Promise<AdminDeps> {
  const db = await createClient();
  return {
    auth: supabaseAdminAuth(db),
    repo: supabaseAdminRepo(db, supabaseUrl()),
    revalidate: (what) => {
      if (what === 'catalog') revalidatePath('/', 'layout'); // shop pages + admin lists
      else revalidatePath('/admin', 'layout');
    },
  };
}

/**
 * For admin pages and the /admin layout. Not logged in → /login?next=...; logged in but
 * not an admin → 404 (does not reveal that the admin area exists).
 */
export async function requireAdminPage(nextPath = '/admin'): Promise<AdminUser> {
  const deps = await createAdminDeps();
  try {
    return await requireAdmin(deps.auth);
  } catch (err) {
    if (err instanceof AdminError && err.code === 'login_required') {
      const next = nextPath.startsWith('/admin') ? nextPath : '/admin';
      redirect(`/login?next=${encodeURIComponent(next)}`);
    }
    notFound();
  }
}

export async function loadAdminDashboard(opts?: { days?: number; lowStockThreshold?: number }): Promise<AdminDashboard> {
  const deps = await createAdminDeps();
  const res = await getAdminDashboardCore(deps, opts);
  if (res.ok) return res.data;
  if (res.code === 'login_required') redirect('/login?next=%2Fadmin');
  if (res.code === 'forbidden') notFound();
  throw new Error(res.message); // shows the nearest error.tsx
}
