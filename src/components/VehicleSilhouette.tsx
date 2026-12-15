import type { SilhouetteKind } from "../lib/catalogue";

/**
 * Hand-drawn flat vehicle silhouettes, one per body shape. No stock
 * photos, no hotlinked images, no icon pack: navy line, mist fill,
 * pale-blue glass, amber road dashes. Decorative — the card text
 * next to it names the vehicle.
 */

const BODIES: Record<SilhouetteKind, { body: string; windows: string }> = {
  // Short hatchback: steep rear, short bonnet.
  citadine: {
    body: "M34 104 L42 76 Q45 66 60 63 L92 58 L118 38 Q124 32 136 32 L178 32 Q194 32 206 46 L224 62 L258 70 Q280 75 285 88 L287 104 Z",
    windows: "M126 44 L104 58 L148 58 L148 44 Z M158 44 L158 58 L202 58 L188 44 Z",
  },
  // Three-box sedan: long bonnet, separate boot.
  berline: {
    body: "M22 104 L30 82 Q33 72 50 69 L96 63 L128 42 Q135 36 148 36 L196 36 Q210 36 222 48 L240 62 L274 68 Q294 72 297 86 L298 104 Z",
    windows: "M136 47 L112 62 L158 62 L158 47 Z M168 47 L168 62 L214 62 L198 47 Z",
  },
  // Tall, upright SUV with roof rails.
  suv: {
    body: "M30 104 L36 64 Q38 54 50 52 L76 48 L96 30 Q101 25 112 25 L206 25 Q218 25 226 34 L248 54 L272 60 Q288 64 290 78 L291 104 Z",
    windows: "M104 37 L88 49 L140 49 L140 37 Z M150 37 L150 49 L196 49 L196 37 Z M206 37 L206 49 L232 52 L214 37 Z",
  },
  // Low, long prestige coupé: sloping roofline, short glasshouse.
  prestige: {
    body: "M18 104 L28 86 Q34 76 58 72 L104 66 L138 46 Q146 40 162 40 L196 40 Q212 40 228 54 L252 66 L286 74 Q300 78 302 90 L302 104 Z",
    windows: "M146 50 L120 64 L164 64 L164 50 Z M174 50 L174 64 L222 64 L202 50 Z",
  },
  // Boxy people-carrier / estate: high roof to the very back.
  utilitaire: {
    body: "M28 104 L34 70 Q36 58 50 55 L84 49 L108 30 Q114 25 126 25 L248 25 Q262 25 266 38 L272 62 L286 70 Q294 75 294 86 L294 104 Z",
    windows: "M116 37 L96 50 L146 50 L146 37 Z M156 37 L156 50 L204 50 L204 37 Z M214 37 L214 50 L254 50 L248 37 Z",
  },
};

export function VehicleSilhouette({
  kind,
  className = "",
}: {
  kind: SilhouetteKind;
  className?: string;
}) {
  const shape = BODIES[kind];
  return (
    <svg
      viewBox="0 0 320 132"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* road: hairline with amber centre dashes, like the hero map */}
      <line x1="8" x2="312" y1="119" y2="119" className="stroke-line" strokeWidth="1.5" />
      <line
        x1="8"
        x2="312"
        y1="119"
        y2="119"
        className="stroke-amber"
        strokeWidth="2.5"
        strokeDasharray="1 16"
        strokeLinecap="round"
      />
      <path
        d={shape.body}
        className="fill-mist stroke-heading"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d={shape.windows}
        className="fill-blue-pale stroke-heading"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* door line + handle, kept minimal */}
      <line x1="160" y1="62" x2="160" y2="100" className="stroke-line" strokeWidth="2" />
      <line x1="168" y1="70" x2="180" y2="70" className="stroke-amber-ink" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="82" cy="104" r="15" className="fill-heading" />
      <circle cx="82" cy="104" r="5.5" className="fill-amber" />
      <circle cx="238" cy="104" r="15" className="fill-heading" />
      <circle cx="238" cy="104" r="5.5" className="fill-amber" />
    </svg>
  );
}
