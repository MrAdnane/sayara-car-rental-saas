/**
 * The road from Casablanca to Agadir through Marrakech, with the
 * three seeded demonstration agencies on it. Drawn by hand as flat
 * SVG in the navy/blue/amber identity. Decorative: the same
 * information is in the text beside it.
 */
export function RouteMap({
  className = "",
  labels,
  ariaLabel = "Casablanca, Marrakech, Agadir",
}: {
  className?: string;
  labels: { casablanca: string; marrakech: string; agadir: string };
  ariaLabel?: string;
}) {
  return (
    <svg
      viewBox="0 0 520 560"
      className={className}
      role="img"
      aria-label={ariaLabel}
    >
      <rect width="520" height="560" className="fill-navy-2" />
      {/* faint latitude hairlines, like a printed road map */}
      {[90, 180, 270, 360, 450].map((y) => (
        <line key={y} x1="0" x2="520" y1={y} y2={y} stroke="#1E3A5C" strokeWidth="1" />
      ))}
      {[110, 220, 330, 440].map((x) => (
        <line key={x} x1={x} x2={x} y1="0" y2="560" stroke="#1E3A5C" strokeWidth="1" />
      ))}

      {/* the road */}
      <path
        d="M392 96 C 330 170, 300 220, 282 292 C 262 372, 210 420, 138 462"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M392 96 C 330 170, 300 220, 282 292 C 262 372, 210 420, 138 462"
        fill="none"
        stroke="#E8A33D"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="1 14"
      />

      {/* Casablanca */}
      <circle cx="392" cy="96" r="7" fill="#E8A33D" />
      <circle cx="392" cy="96" r="13" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
      <text x="392" y="64" textAnchor="middle" fill="#FFFFFF" fontSize="19" fontFamily="Inter, system-ui, sans-serif" fontWeight="800">
        {labels.casablanca}
      </text>
      <text x="392" y="132" textAnchor="middle" fill="#C7D6E8" fontSize="11" letterSpacing="2" fontFamily="Inter, system-ui, sans-serif">
        CASA WHEELS LOCATION
      </text>

      {/* Marrakech */}
      <circle cx="282" cy="292" r="7" fill="#E8A33D" />
      <circle cx="282" cy="292" r="13" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
      <text x="306" y="286" fill="#FFFFFF" fontSize="19" fontFamily="Inter, system-ui, sans-serif" fontWeight="800">
        {labels.marrakech}
      </text>
      <text x="306" y="306" fill="#C7D6E8" fontSize="11" letterSpacing="2" fontFamily="Inter, system-ui, sans-serif">
        MEDINA RENT CARS
      </text>

      {/* Agadir */}
      <circle cx="138" cy="462" r="7" fill="#E8A33D" />
      <circle cx="138" cy="462" r="13" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
      <text x="138" y="500" textAnchor="middle" fill="#FFFFFF" fontSize="19" fontFamily="Inter, system-ui, sans-serif" fontWeight="800">
        {labels.agadir}
      </text>
      <text x="138" y="520" textAnchor="middle" fill="#C7D6E8" fontSize="11" letterSpacing="2" fontFamily="Inter, system-ui, sans-serif">
        SAHARA DRIVE LOCATION
      </text>

      {/* minimal vehicle silhouette beside the road, level side profile (Phase 10: the old 24-degree tilt read as a mistake) */}
      <g transform="translate(322 200)" stroke="#FFFFFF" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-26 6 L-20 -6 Q-18 -10 -12 -10 L8 -10 Q14 -10 18 -4 L26 6" />
        <path d="M-30 6 H30 V12 H24" />
        <path d="M-30 12 H-24" />
        <circle cx="-17" cy="12" r="4.5" fill="#0B2440" />
        <circle cx="17" cy="12" r="4.5" fill="#0B2440" />
        <path d="M-12.5 12 H12.5" />
      </g>
    </svg>
  );
}
