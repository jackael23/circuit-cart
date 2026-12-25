import Link from "next/link";
import { CartBadge } from "@/components/cart-badge";
import { canSeeAdminLink, getCategories, getSignedInUser, isDemoMode } from "@/lib/shop/store";
import { signOut } from "@/app/actions/auth";

export default async function ShopLayout({ children }: LayoutProps<"/">) {
  const demo = isDemoMode();
  const [categories, user] = await Promise.all([getCategories(), getSignedInUser()]);
  let accountCount: number | null = null;
  let admin = false;
  if (user) {
    admin = await canSeeAdminLink();
    const { loadCart } = await import("@/lib/cart/server");
    accountCount = (await loadCart())?.itemCount ?? 0;
  }

  return (
    <>
      {demo && (
        <div className="bg-ink px-4 py-2 text-center text-xs text-paper">
          <span className="font-semibold text-volt">Demo mode:</span> sample products, no database yet. Login and checkout turn on once Supabase and Stripe keys are added.
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-volt ring-1 ring-ink" aria-hidden>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M4 12h5l2-4 2 8 2-4h5" />
              </svg>
            </span>
            Circuit Cart
          </Link>
          <form action="/products" role="search" className="order-last w-full sm:order-none sm:w-auto sm:flex-1">
            <label htmlFor="site-search" className="sr-only">
              Search gadgets
            </label>
            <input
              id="site-search"
              name="q"
              type="search"
              placeholder="Search earbuds, chargers, usb-c…"
              className="h-10 w-full rounded-full bg-card px-4 text-sm ring-1 ring-line placeholder:text-muted focus:ring-ink focus:outline-none"
            />
          </form>
          <nav className="ml-auto flex items-center gap-3 text-sm">
            {user ? (
              <form action={signOut} className="flex items-center gap-3">
                {admin && (
                  <Link href="/admin" className="font-medium hover:underline">
                    Admin
                  </Link>
                )}
                <span className="hidden max-w-40 truncate text-muted md:inline">{user.email}</span>
                <button className="font-medium hover:underline">Log out</button>
              </form>
            ) : (
              <Link href="/login" className="font-medium hover:underline">
                Log in
              </Link>
            )}
            <CartBadge accountCount={accountCount} />
          </nav>
        </div>
        <nav aria-label="Categories" className="mx-auto flex max-w-6xl gap-5 overflow-x-auto px-4 pb-3 text-sm text-muted sm:px-6">
          <Link href="/products" className="shrink-0 hover:text-ink">
            All
          </Link>
          {categories.map((c) => (
            <Link key={c.id} href={`/products?category=${c.slug}`} className="shrink-0 hover:text-ink">
              {c.name}
            </Link>
          ))}
        </nav>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-20 border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted sm:flex-row sm:justify-between sm:px-6">
          <p>Circuit Cart is a portfolio demo. Brands are made up; payments run in Stripe test mode only.</p>
          <p>Next.js · Supabase · Stripe</p>
        </div>
      </footer>
    </>
  );
}
