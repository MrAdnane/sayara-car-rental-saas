/**
 * Hero visual: the road from Casablanca to Agadir through Marrakech,
 * with the three seeded demonstration agencies on it. Drawn by hand
 * as flat SVG — a map panel, not a stock photo and not an illustration
 * pack. Decorative: the same information is in the text beside it.
 */
export function RouteMap({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 520 560"
      className={className}
      role="img"
      aria-label="Itinéraire de démonstration : Casablanca, Marrakech, Agadir"
    >
      <rect width="520" height="560" className="fill-green" />
      {/* faint latitude hairlines, like a printed road map */}
      {[90, 180, 270, 360, 450].map((y) => (
        <line key={y} x1="0" x2="520" y1={y} y2={y} stroke="#2A4A3E" strokeWidth="1" />
      ))}
      {[110, 220, 330, 440].map((x) => (
        <line key={x} x1={x} x2={x} y1="0" y2="560" stroke="#2A4A3E" strokeWidth="1" />
      ))}

      {/* the road */}
      <path
        d="M392 96 C 330 170, 300 220, 282 292 C 262 372, 210 420, 138 462"
        fill="none"
        stroke="#F7F3EC"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M392 96 C 330 170, 300 220, 282 292 C 262 372, 210 420, 138 462"
        fill="none"
        stroke="#C98A2D"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="1 14"
      />

      {/* Casablanca */}
      <circle cx="392" cy="96" r="7" fill="#C98A2D" />
      <circle cx="392" cy="96" r="13" fill="none" stroke="#F7F3EC" strokeWidth="1.5" />
      <text x="392" y="64" textAnchor="middle" fill="#F7F3EC" fontSize="19" fontWeight="600" fontFamily="Fraunces, Georgia, serif">
        Casablanca
      </text>
      <text x="392" y="132" textAnchor="middle" fill="#E9D9B8" fontSize="11" letterSpacing="2" fontFamily="Inter, system-ui, sans-serif">
        CASA WHEELS LOCATION
      </text>

      {/* Marrakech */}
      <circle cx="282" cy="292" r="7" fill="#C98A2D" />
      <circle cx="282" cy="292" r="13" fill="none" stroke="#F7F3EC" strokeWidth="1.5" />
      <text x="306" y="286" fill="#F7F3EC" fontSize="19" fontWeight="600" fontFamily="Fraunces, Georgia, serif">
        Marrakech
      </text>
      <text x="306" y="306" fill="#E9D9B8" fontSize="11" letterSpacing="2" fontFamily="Inter, system-ui, sans-serif">
        MEDINA RENT CARS
      </text>

      {/* Agadir */}
      <circle cx="138" cy="462" r="7" fill="#C98A2D" />
      <circle cx="138" cy="462" r="13" fill="none" stroke="#F7F3EC" strokeWidth="1.5" />
      <text x="138" y="500" textAnchor="middle" fill="#F7F3EC" fontSize="19" fontWeight="600" fontFamily="Fraunces, Georgia, serif">
        Agadir
      </text>
      <text x="138" y="520" textAnchor="middle" fill="#E9D9B8" fontSize="11" letterSpacing="2" fontFamily="Inter, system-ui, sans-serif">
        SAHARA DRIVE LOCATION
      </text>

      {/* minimal vehicle silhouette on the road, side profile */}
      <g transform="translate(318 196) rotate(24)" stroke="#F7F3EC" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-26 6 L-20 -6 Q-18 -10 -12 -10 L8 -10 Q14 -10 18 -4 L26 6" />
        <path d="M-30 6 H30 V12 H24" />
        <path d="M-30 12 H-24" />
        <circle cx="-17" cy="12" r="4.5" fill="#123B2F" />
        <circle cx="17" cy="12" r="4.5" fill="#123B2F" />
        <path d="M-12.5 12 H12.5" />
      </g>
    </svg>
  );
}
