/**
 * Guard for every page under /admin: not logged in → /login, not an admin → 404.
 * This is only the first wall. Each admin server action checks the role again, and RLS
 * checks it in the database.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { requireAdminPage } from '../../lib/admin/server';

export const dynamic = 'force-dynamic'; // never cache admin pages

const NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/products', label: 'Products' },
  { href: '/admin/orders', label: 'Orders' },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAdminPage();
  return (
    <>
      <header className="border-b border-ink bg-ink text-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-sm sm:px-6">
          <Link href="/admin" className="font-display text-lg font-bold tracking-tight">
            Circuit Cart <span className="text-volt">Admin</span>
          </Link>
          <nav aria-label="Admin" className="flex gap-5">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="py-1 font-medium hover:text-volt">
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-4 sm:ml-auto">
            <span className="hidden max-w-52 truncate text-paper/70 md:inline">{user.email}</span>
            <Link href="/" className="py-1 font-medium hover:text-volt">
              View shop
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-8 sm:px-6">{children}</main>
    </>
  );
}
