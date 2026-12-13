/**
 * Sayara logo.
 *
 * The mark is a single road that folds into an "S" (Sayara, سيارة),
 * drawn as one thick stroke so it stays legible at favicon size.
 * The sand dot is the departure point — the pin on the map where
 * the trip starts. No car pictogram, no gradient, no container box.
 *
 * Colour comes from `currentColor` for the road, so the same mark
 * works in deep green on paper and in paper on deep green.
 */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M35 9H20a7.5 7.5 0 0 0 0 15h8a7.5 7.5 0 0 1 0 15H13"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="38.5" cy="9" r="3.5" className="fill-sand" />
    </svg>
  );
}

interface LogoProps {
  /** Show the "Location multi-agences au Maroc" line under the name. */
  tagline?: boolean;
  /** Compact mark-only version (favicon-style placements). */
  markOnly?: boolean;
  className?: string;
}

export function Logo({ tagline = false, markOnly = false, className = "" }: LogoProps) {
  if (markOnly) {
    return (
      <span className={`inline-flex ${className}`} role="img" aria-label="Sayara">
        <LogoMark />
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className="h-9 w-9 shrink-0" />
      <span className="leading-none">
        <span className="block font-display text-[1.55rem] font-semibold tracking-tight">
          Sayara
        </span>
        {tagline && (
          <span className="mt-1 block text-[0.62rem] font-semibold uppercase tracking-[0.18em] opacity-70">
            Location multi-agences au Maroc
          </span>
        )}
      </span>
    </span>
  );
}
