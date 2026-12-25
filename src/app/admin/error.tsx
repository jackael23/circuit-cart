"use client";

export default function AdminErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="rounded-3xl bg-card p-8 ring-1 ring-line">
      <h1 className="font-display text-2xl font-bold">This page did not load.</h1>
      <p className="mt-2 text-muted">The database may be asleep or offline. Try again in a moment.</p>
      <button type="button" onClick={reset} className="mt-5 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper">
        Try again
      </button>
    </div>
  );
}
