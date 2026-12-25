"use client";
import { useRouter } from "next/navigation";

/** Sort dropdown. Links are built on the server (catalogHref), so the URL stays the source of truth. */
export function SortSelect({ options, current }: { options: { value: string; label: string; href: string }[]; current: string }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">Sort</span>
      <select
        value={current}
        onChange={(e) => {
          const opt = options.find((o) => o.value === e.target.value);
          if (opt) router.push(opt.href);
        }}
        className="h-9 rounded-full bg-card px-3 ring-1 ring-line focus:ring-ink focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
