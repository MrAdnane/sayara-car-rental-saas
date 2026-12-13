import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { homePathForRole, roleLabel } from "../lib/roles";
import { Logo } from "./Logo";
import { btnPrimary, btnSecondary } from "./ui";

const anchorLinks = [
  { to: "/#comment-ca-marche", label: "Comment ça marche" },
  { to: "/#agences", label: "Agences partenaires" },
  { to: "/#pour-les-agences", label: "Pour les agences" },
];

export function Layout() {
  const { loading, user, profile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the mobile menu on every navigation, and honour #anchors
  // when arriving from another page.
  useEffect(() => {
    setMenuOpen(false);
    if (location.hash) {
      const target = document.querySelector(location.hash);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      window.scrollTo({ top: 0 });
    }
  }, [location.pathname, location.hash]);

  function handleSignOut() {
    signOut();
    navigate("/", { replace: true });
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    isActive
      ? "font-semibold text-green underline decoration-sand decoration-2 underline-offset-6"
      : "font-medium text-ink transition-colors hover:text-green";

  const accountLinks = !loading && !user && (
    <>
      <Link to="/connexion" className="font-medium text-ink transition-colors hover:text-green">
        Connexion
      </Link>
      <Link to="/inscription" className={`${btnPrimary} min-h-10 px-4 py-2 text-sm`}>
        Créer un compte
      </Link>
    </>
  );

  const signedInLinks = !loading && user && (
    <>
      <Link
        to={homePathForRole(profile?.role)}
        className="font-medium text-ink transition-colors hover:text-green"
      >
        Mon espace
      </Link>
      {profile && (
        <span className="hidden items-center gap-2 text-sm text-muted xl:flex">
          {profile.full_name || "Compte"}
          <span className="border border-line bg-surface px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-green">
            {roleLabel(profile.role)}
          </span>
        </span>
      )}
      <button
        type="button"
        onClick={handleSignOut}
        className={`${btnSecondary} min-h-10 px-4 py-2 text-sm`}
      >
        Déconnexion
      </button>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-paper">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-5 px-5 py-3.5 sm:px-8 xl:gap-8">
          <Link to="/" aria-label="Sayara — accueil" className="shrink-0 text-green">
            <Logo />
          </Link>

          <nav aria-label="Navigation principale" className="ml-auto hidden lg:block">
            <ul className="flex items-center gap-5 text-[0.95rem] xl:gap-7">
              <li>
                <NavLink to="/vehicules" className={navLinkClass}>
                  Véhicules
                </NavLink>
              </li>
              {anchorLinks.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="font-medium text-ink transition-colors hover:text-green"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li className="flex items-center gap-4 border-l border-line pl-5 xl:gap-5 xl:pl-7">
                {accountLinks}
                {signedInLinks}
              </li>
            </ul>
          </nav>

          {/* Mobile menu button sits on the right; the panel below
              opens from that same right side. */}
          <button
            type="button"
            className="ml-auto flex min-h-11 min-w-11 items-center justify-center text-green lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="menu-mobile"
            aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              {menuOpen ? (
                <path d="M5 5l14 14M19 5L5 19" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h10" />
              )}
            </svg>
          </button>
        </div>

        {menuOpen && (
          <nav
            id="menu-mobile"
            aria-label="Navigation mobile"
            className="border-t border-line bg-paper lg:hidden"
          >
            <ul className="ml-auto flex w-full max-w-sm flex-col items-end gap-1 px-5 py-4 text-right">
              <li>
                <NavLink to="/" end className={`${navLinkClass({ isActive: location.pathname === "/" })} block py-2.5`}>
                  Accueil
                </NavLink>
              </li>
              <li>
                <NavLink to="/vehicules" className={`${navLinkClass({ isActive: location.pathname.startsWith("/vehicules") })} block py-2.5`}>
                  Véhicules
                </NavLink>
              </li>
              {anchorLinks.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="block py-2.5 font-medium text-ink">
                    {link.label}
                  </Link>
                </li>
              ))}
              <li className="mt-3 flex flex-col items-end gap-3 border-t border-line pt-4">
                {accountLinks}
                {signedInLinks}
              </li>
            </ul>
          </nav>
        )}
      </header>

      <main className="w-full flex-1">
        <Outlet />
      </main>

      <footer className="bg-green-deep text-paper">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Logo tagline className="text-paper" />
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-paper/75">
              Des agences de location locales, réunies sur une même
              plateforme. Un compte pour les clients, un espace privé
              pour chaque agence.
            </p>
          </div>
          <nav aria-label="Liens du pied de page">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-sand-pale">
              Plateforme
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/vehicules" className="text-paper/85 transition-colors hover:text-paper">
                  Véhicules disponibles
                </Link>
              </li>
              <li>
                <Link to="/#comment-ca-marche" className="text-paper/85 transition-colors hover:text-paper">
                  Comment ça marche
                </Link>
              </li>
              <li>
                <Link to="/#agences" className="text-paper/85 transition-colors hover:text-paper">
                  Agences partenaires
                </Link>
              </li>
              <li>
                <Link to="/#pour-les-agences" className="text-paper/85 transition-colors hover:text-paper">
                  Pour les agences
                </Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Compte">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-sand-pale">
              Compte
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/connexion" className="text-paper/85 transition-colors hover:text-paper">
                  Connexion
                </Link>
              </li>
              <li>
                <Link to="/inscription" className="text-paper/85 transition-colors hover:text-paper">
                  Créer un compte client
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-line-dark">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap gap-x-6 gap-y-1 px-5 py-4 text-xs leading-relaxed text-paper/60 sm:px-8">
            <span>Sayara est un projet portfolio d'Adnane Mouloudi, développeur full stack.</span>
            <span>Agences et véhicules de démonstration — paiement à l'agence, aucun paiement en ligne.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
