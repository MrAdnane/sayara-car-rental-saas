import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "./Logo";

/**
 * Split layout for connexion / inscription / API indisponible:
 * a deep-green brand panel (logo, the road, three concrete facts)
 * beside the form on paper. On mobile the panel becomes a compact
 * band on top so the form stays first.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-7xl lg:min-h-[calc(100vh-4.5rem)] lg:grid-cols-[0.9fr_1.1fr]">
      <aside className="relative overflow-hidden bg-green px-5 py-8 text-paper sm:px-8 lg:flex lg:flex-col lg:justify-between lg:py-12">
        <Link to="/" aria-label="Sayara — accueil" className="inline-block text-paper">
          <Logo tagline />
        </Link>

        <div className="mt-8 hidden lg:block">
          <p className="font-display text-3xl font-medium leading-snug">
            « Le dossier client suit le conducteur, d'une agence à
            l'autre. »
          </p>
          <ul className="mt-8 space-y-3 text-sm leading-relaxed text-paper/80">
            <li className="border-t border-line-dark pt-3">
              Casablanca — Marrakech — Agadir, un seul compte.
            </li>
            <li className="border-t border-line-dark pt-3">
              Prix et caution en dirhams, affichés avant la demande.
            </li>
            <li className="border-t border-line-dark pt-3">
              Chaque agence ne voit que ses propres véhicules et clients.
            </li>
          </ul>
        </div>

        {/* the road, small, at the foot of the panel */}
        <svg
          viewBox="0 0 320 90"
          className="mt-8 hidden w-full max-w-xs lg:block"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M14 74 C 90 74, 110 18, 168 18 C 226 18, 240 58, 306 58"
            fill="none"
            stroke="#F7F3EC"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M14 74 C 90 74, 110 18, 168 18 C 226 18, 240 58, 306 58"
            fill="none"
            stroke="#C98A2D"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="1 11"
          />
          <circle cx="14" cy="74" r="5" fill="#C98A2D" />
          <circle cx="168" cy="18" r="5" fill="#C98A2D" />
          <circle cx="306" cy="58" r="5" fill="#C98A2D" />
        </svg>
      </aside>

      <div className="flex items-start justify-center px-5 py-10 sm:px-8 lg:items-center lg:py-16">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
