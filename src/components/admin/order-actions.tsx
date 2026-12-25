"use client";
import { useState, useTransition } from "react";
import { updateOrderStatus } from "@/app/actions/admin";
import type { OrderStatus } from "@/types/db";

const ACTION: Partial<Record<OrderStatus, string>> = {
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
  cancelled: "Cancel order",
};

export function OrderActions({ orderId, status, next }: { orderId: string; status: OrderStatus; next: OrderStatus[] }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function change(to: OrderStatus) {
    setNote(null);
    startTransition(async () => {
      try {
        const res = await updateOrderStatus(orderId, status, to);
        setNote({ ok: res.ok, text: res.message ?? "Order updated." });
      } catch {
        setNote({ ok: false, text: "That did not go through. Please try again." });
      }
      setAsking(false);
    });
  }

  const forward = next.filter((s) => s !== "cancelled" && s !== "paid"); // only the payment system marks orders paid
  const quiet = "h-11 rounded-full px-5 font-medium ring-1 ring-line hover:ring-ink disabled:opacity-50";
  return (
    <div className="flex flex-col gap-3 text-sm">
      {asking ? (
        <>
          <p>
            Cancel this order?{" "}
            {status === "paid" && "Its items go back in stock. You still need to refund the payment yourself in Stripe. "}
            This cannot be undone.
          </p>
          <button type="button" disabled={pending} onClick={() => change("cancelled")} className="h-11 rounded-full bg-sale px-5 font-medium text-white disabled:opacity-50">
            {pending ? "Cancelling…" : "Yes, cancel it"}
          </button>
          <button type="button" disabled={pending} onClick={() => setAsking(false)} className={quiet}>
            Keep the order
          </button>
        </>
      ) : (
        <>
          {forward.map((s) => (
            <button
              key={s}
              type="button"
              disabled={pending}
              onClick={() => change(s)}
              className="h-12 rounded-full bg-ink px-5 font-display text-base font-semibold text-volt hover:bg-ink/85 disabled:opacity-50"
            >
              {pending ? "Please wait…" : ACTION[s]}
            </button>
          ))}
          {next.includes("cancelled") && (
            <button type="button" disabled={pending} onClick={() => setAsking(true)} className={`${quiet} text-sale`}>
              Cancel order…
            </button>
          )}
          {next.length === 0 && <p className="text-muted">Nothing left to do for this order.</p>}
        </>
      )}
      {note && (
        <p role={note.ok ? "status" : "alert"} className={`font-medium ${note.ok ? "" : "text-sale"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}
