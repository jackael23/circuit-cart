/**
 * Guard for every page under /admin: not logged in → /login, not an admin → 404.
 * This is only the first wall. Each admin server action checks the role again, and RLS
 * checks it in the database.
 *
 * Mira: add the admin navigation/markup around {children} here.
 */
import type { ReactNode } from 'react';
import { requireAdminPage } from '../../lib/admin/server';

export const dynamic = 'force-dynamic'; // never cache admin pages

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdminPage();
  return <>{children}</>;
}
