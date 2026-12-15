/**
 * Sayara logo.
 *
 * The mark is a single road that folds into an "S" (Sayara, سيارة),
 * drawn as one thick stroke so it stays legible at favicon size.
 * The amber dot is the departure point — the pin on the map where
 * the trip starts, echoing the night-lamp amber of the identity.
 * No car pictogram, no gradient, no container box.
 *
 * Colour comes from `currentColor` for the road, so the same mark
 * works in navy on white and in white on navy.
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
      <circle cx="38.5" cy="9" r="3.5" className="fill-amber" />
    </svg>
  );
}

interface LogoProps {
  /** Show the tagline under the name (translated by the caller). */
  tagline?: boolean;
  taglineText?: string;
  /** Compact mark-only version (favicon-style placements). */
  markOnly?: boolean;
  className?: string;
}

export function Logo({
  tagline = false,
  taglineText = "Location multi-agences au Maroc",
  markOnly = false,
  className = "",
}: LogoProps) {
  if (markOnly) {
    return (
      <span className={`inline-flex ${className}`} role="img" aria-label="Sayara">
        <LogoMark />
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
      <span className="leading-none">
        <span className="block font-display text-[1.35rem] sm:text-[1.55rem] font-extrabold tracking-tight">
          Sayara
        </span>
        {tagline && (
          <span className="mt-1 block text-[0.62rem] font-bold uppercase tracking-[0.18em] opacity-70">
            {taglineText}
          </span>
        )}
      </span>
    </span>
  );
}
