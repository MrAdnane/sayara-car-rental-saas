import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { LanguageToggle, useLanguage } from "../i18n/LanguageContext";
import { ThemeToggle } from "../theme/ThemeContext";
import { homePathForRole, roleLabel } from "../lib/roles";
import { Logo } from "./Logo";
import { btnOnDark } from "./ui";

/** Signed-in areas render their own dark sidebar shell. */
const DASHBOARD_PATHS = ["/espace-client", "/espace-agence", "/admin"];

export function Layout() {
  const { loading, user, profile, signOut } = useAuth();
  const { lang, t } = useLanguage();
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

  if (DASHBOARD_PATHS.includes(location.pathname)) {
    return <Outlet />;
  }

  const anchorLinks = [
    { to: "/#comment-ca-marche", label: t("nav.how") },
    { to: "/#agences", label: t("nav.agencies") },
    { to: "/#pour-les-agences", label: t("nav.forAgencies") },
  ];

  function handleSignOut() {
    signOut();
    navigate("/", { replace: true });
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    isActive
      ? "font-semibold text-white underline decoration-amber decoration-2 underline-offset-6"
      : "font-medium text-cloud-muted transition-colors hover:text-white";

  const accountLinks = !loading && !user && (
    <>
      <Link
        to="/connexion"
        className="font-medium text-cloud-muted transition-colors hover:text-white"
      >
        {t("nav.login")}
      </Link>
      <Link to="/inscription" className={`${btnOnDark} px-4 py-2 text-sm`}>
        {t("nav.register")}
      </Link>
    </>
  );

  const signedInLinks = !loading && user && (
    <>
      <Link
        to={homePathForRole(profile?.role)}
        className="font-medium text-cloud-muted transition-colors hover:text-white"
      >
        {t("nav.mySpace")}
      </Link>
      {profile && (
        <span className="hidden items-center gap-2 text-sm text-cloud-muted xl:flex">
          {profile.full_name || t("nav.account")}
          <span className="rounded-full border border-line-dark bg-navy-2 px-2 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-amber">
            {roleLabel(profile.role, lang)}
          </span>
        </span>
      )}
      <button
        type="button"
        onClick={handleSignOut}
        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10"
      >
        {t("nav.logout")}
      </button>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 bg-navy text-white shadow-md">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 xl:gap-8">
          <Link to="/" aria-label={t("nav.homeAria")} className="shrink-0 text-white">
            <Logo />
          </Link>

          <nav aria-label={t("nav.mainNav")} className="ml-auto hidden lg:block">
            <ul className="flex items-center gap-5 text-[0.95rem] xl:gap-7">
              <li>
                <NavLink to="/vehicules" className={navLinkClass}>
                  {t("nav.vehicles")}
                </NavLink>
              </li>
              {anchorLinks.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="font-medium text-cloud-muted transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li className="flex items-center gap-3 border-l border-line-dark pl-5 xl:gap-4 xl:pl-7">
                <ThemeToggle />
                <LanguageToggle />
                {accountLinks}
                {signedInLinks}
              </li>
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-1 lg:hidden">
            <ThemeToggle />
            <LanguageToggle />
            {/* Mobile menu button sits on the right; the panel below
                opens from that same right side. */}
            <button
              type="button"
              className="flex min-h-11 min-w-11 items-center justify-center text-white"
              aria-expanded={menuOpen}
              aria-controls="menu-mobile"
              aria-label={menuOpen ? t("nav.closeMenu") : t("nav.openMenu")}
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
        </div>

        {menuOpen && (
          <nav
            id="menu-mobile"
            aria-label={t("nav.mobileNav")}
            className="border-t border-line-dark bg-navy lg:hidden"
          >
            <ul className="ml-auto flex w-full max-w-sm flex-col items-end gap-1 px-5 py-4 text-right">
              <li>
                <NavLink
                  to="/"
                  end
                  className={`${navLinkClass({ isActive: location.pathname === "/" })} flex min-h-11 items-center py-2.5`}
                >
                  {t("nav.home")}
                </NavLink>
              </li>
              <li>
                <NavLink
                  to="/vehicules"
                  className={`${navLinkClass({ isActive: location.pathname.startsWith("/vehicules") })} flex min-h-11 items-center py-2.5`}
                >
                  {t("nav.vehicles")}
                </NavLink>
              </li>
              {anchorLinks.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="flex min-h-11 items-center py-2.5 font-medium text-cloud-muted"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li className="mt-3 flex flex-col items-end gap-3 border-t border-line-dark pt-4">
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

      <footer className="bg-navy text-white">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Logo tagline taglineText={t("brand.tagline")} className="text-white" />
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-cloud-muted">
              {t("footer.blurb")}
            </p>
          </div>
          <nav aria-label={t("nav.footerNav")}>
            <p className="text-[0.72rem] font-bold uppercase tracking-[0.22em] text-amber">
              {t("footer.platform")}
            </p>
            <ul className="mt-2 text-sm [&_a]:flex [&_a]:min-h-11 [&_a]:items-center">
              <li>
                <Link to="/vehicules" className="text-cloud-muted transition-colors hover:text-white">
                  {t("footer.availableVehicles")}
                </Link>
              </li>
              {anchorLinks.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="text-cloud-muted transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <a
                  href="https://github.com/MrAdnane/sayara-car-rental-saas/blob/main/docs/PHOTO-CREDITS.md"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cloud-muted transition-colors hover:text-white"
                >
                  {t("footer.photoCredits")}
                </a>
              </li>
            </ul>
          </nav>
          <nav aria-label={t("nav.account")}>
            <p className="text-[0.72rem] font-bold uppercase tracking-[0.22em] text-amber">
              {t("nav.account")}
            </p>
            <ul className="mt-2 text-sm [&_a]:flex [&_a]:min-h-11 [&_a]:items-center">
              <li>
                <Link to="/connexion" className="text-cloud-muted transition-colors hover:text-white">
                  {t("nav.login")}
                </Link>
              </li>
              <li>
                <Link to="/inscription" className="text-cloud-muted transition-colors hover:text-white">
                  {t("footer.createClient")}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-line-dark">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap gap-x-6 gap-y-1 px-5 py-4 text-xs leading-relaxed text-cloud-muted/80 sm:px-8">
            <span>{t("footer.portfolio")}</span>
            <span>{t("footer.demo")}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
