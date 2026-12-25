import type { Metadata } from "next";
import Link from "next/link";
import { getOrderBySessionId } from "@/lib/queries";
import { formatPeso } from "@/lib/money";
import { isDemoMode } from "@/lib/shop/store";

export const metadata: Metadata = { title: "Order received" };

export default async function CheckoutSuccessPage({ searchParams }: PageProps<"/checkout/success">) {
  const sp = await searchParams;
  const sessionId = typeof sp.session_id === "string" ? sp.session_id : null;
  let order = null;
  if (sessionId && !isDemoMode()) {
    const { createClient } = await import("@/lib/supabase/server");
    order = await getOrderBySessionId(await createClient(), sessionId);
  }

  return (
    <div className="mx-auto max-w-lg px-4 pt-16 text-center">
      {!order ? (
        <>
          <h1 className="font-display text-3xl font-bold">We couldn’t find that order.</h1>
          <p className="mt-2 text-muted">If you just paid, give it a moment and refresh.</p>
        </>
      ) : order.status === "pending" ? (
        <>
          <h1 className="font-display text-3xl font-bold">Confirming your payment…</h1>
          <p className="mt-2 text-muted">This usually takes a few seconds. Refresh this page to check again.</p>
        </>
      ) : (
        <>
          <p className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-volt text-2xl ring-1 ring-ink" aria-hidden>
            ✓
          </p>
          <h1 className="mt-4 font-display text-3xl font-bold">Thank you! Your order is in.</h1>
          <p className="mt-2 text-muted">
            {order.items.length} item{order.items.length === 1 ? "" : "s"} · {formatPeso(order.total_cents)} · status: {order.status}
          </p>
        </>
      )}
      <Link href="/products" className="mt-8 inline-block rounded-full bg-ink px-6 py-3 font-medium text-paper">
        Keep shopping
      </Link>
    </div>
  );
}
