/**
 * Placeholder product art (the seed has no photos yet, and we never use real brand images).
 * A tinted circuit-grid panel with a line icon for the category. When the product has an
 * uploaded photo (product.images[0], from /admin), that is shown instead.
 */
const TINTS: Record<string, string> = {
  audio: "#e9e4ff",
  "chargers-power": "#efffc2",
  wearables: "#ffe6dc",
  "phone-accessories": "#dff1ff",
  "smart-home": "#fff3c9",
  "computer-accessories": "#e2f6ea",
};

function Icon({ slug }: { slug: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (slug) {
    case "audio":
      return (
        <g {...common}>
          <path d="M14 34v-6a18 18 0 0 1 36 0v6" />
          <rect x="10" y="33" width="10" height="16" rx="4" />
          <rect x="44" y="33" width="10" height="16" rx="4" />
        </g>
      );
    case "chargers-power":
      return (
        <g {...common}>
          <rect x="18" y="14" width="28" height="38" rx="6" />
          <path d="M26 14V8M38 14V8M34 22l-6 11h8l-6 11" />
        </g>
      );
    case "wearables":
      return (
        <g {...common}>
          <path d="M24 14l2-8h12l2 8M24 50l2 8h12l2-8" />
          <rect x="18" y="14" width="28" height="36" rx="8" />
          <path d="M32 25v8l5 3" />
        </g>
      );
    case "phone-accessories":
      return (
        <g {...common}>
          <rect x="21" y="8" width="22" height="48" rx="5" />
          <path d="M29 13h6M30 50h4" />
        </g>
      );
    case "smart-home":
      return (
        <g {...common}>
          <path d="M12 30L32 13l20 17" />
          <path d="M17 26v24h30V26" />
          <path d="M26 40a8 8 0 0 1 12 0M29 44a3.5 3.5 0 0 1 6 0" />
        </g>
      );
    default:
      return (
        <g {...common}>
          <rect x="8" y="20" width="48" height="24" rx="4" />
          <path d="M14 27h4M22 27h4M30 27h4M38 27h4M46 27h4M14 33h4M22 33h4M30 33h4M38 33h4M46 33h4M20 39h24" />
        </g>
      );
  }
}

export function ProductArt({
  categorySlug,
  label,
  size = "md",
  src,
}: {
  categorySlug: string;
  label: string;
  size?: "md" | "lg";
  src?: string;
}) {
  if (src) {
    return (
      <div className="aspect-square w-full overflow-hidden rounded-2xl bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- already small files from our own storage bucket */}
        <img src={src} alt={label} loading={size === "lg" ? "eager" : "lazy"} className="h-full w-full object-contain" />
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label={label}
      className="circuit-grid relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl"
      style={{ backgroundColor: TINTS[categorySlug] ?? "#eeeeee" }}
    >
      <svg viewBox="0 0 64 64" className={size === "lg" ? "h-1/2 w-1/2 text-ink" : "h-2/5 w-2/5 text-ink"} aria-hidden>
        <Icon slug={categorySlug} />
      </svg>
    </div>
  );
}
