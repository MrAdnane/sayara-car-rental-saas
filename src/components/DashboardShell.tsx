import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { LanguageToggle, useLanguage } from "../i18n/LanguageContext";
import { ThemeToggle } from "../theme/ThemeContext";
import { roleLabel } from "../lib/roles";
import { Logo } from "./Logo";

export interface DashboardSection {
  /** Anchor id of a section that exists on the page. No dead links. */
  id: string;
  label: string;
  /**
   * Optional sidebar group heading (Phase 10). Consecutive sections
   * sharing a group render under one small heading; spaces with few
   * sections (client, admin) simply omit it.
   */
  group?: string;
}

/**
 * Signed-in shell inspired by Atlas Fleet's admin: a dark navy
 * sidebar on desktop, a top bar with a right-side menu panel on
 * mobile (button and panel on the same side). Sections are anchors
 * to content that already exists on the page.
 */
export function DashboardShell({
  spaceLabel,
  sections,
  children,
}: {
  spaceLabel: string;
  sections: DashboardSection[];
  children: ReactNode;
}) {
  const { profile, signOut } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  function handleSignOut() {
    signOut();
    navigate("/", { replace: true });
  }

  const sectionLinks = (onNavigate?: () => void) => (
    <ul className="space-y-1">
      {sections.map((section, index) => (
        <li key={section.id}>
          {section.group && section.group !== sections[index - 1]?.group && (
            <p className="px-3.5 pb-1 pt-4 text-[0.68rem] font-bold uppercase tracking-[0.18em] text-amber first:pt-1">
              {section.group}
            </p>
          )}
          <a
            href={`#${section.id}`}
            onClick={onNavigate}
            className="flex min-h-11 items-center rounded-lg px-3.5 py-2.5 font-medium text-cloud-muted transition hover:bg-navy-3 hover:text-white"
          >
            {section.label}
          </a>
        </li>
      ))}
    </ul>
  );

  const accountBlock = (
    <div className="space-y-3">
      {profile && (
        <div className="px-1">
          <p className="truncate font-semibold text-white">
            {profile.full_name || t("nav.account")}
          </p>
          <p className="truncate text-sm text-cloud-muted">{profile.email}</p>
          <span className="mt-2 inline-block rounded-full border border-line-dark bg-navy-2 px-2 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-amber">
            {roleLabel(profile.role, lang)}
          </span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <LanguageToggle />
      </div>
      <div className="flex flex-col gap-1">
        <Link
          to="/"
          className="flex min-h-11 items-center rounded-lg px-3.5 py-2.5 font-medium text-cloud-muted transition hover:bg-navy-3 hover:text-white"
        >
          {t("dash.backToSite")}
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex min-h-11 w-full items-center rounded-lg px-3.5 py-2.5 text-left font-medium text-cloud-muted transition hover:bg-navy-3 hover:text-white"
        >
          {t("nav.logout")}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cloud lg:grid lg:grid-cols-[17rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col bg-navy px-5 py-6 text-white lg:flex">
        <Link to="/" aria-label={t("nav.homeAria")} className="text-white">
          <Logo />
        </Link>
        <p className="mt-6 px-1 text-[0.72rem] font-bold uppercase tracking-[0.22em] text-amber">
          {spaceLabel}
        </p>
        <nav aria-label={t("dash.menu")} className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
          {sectionLinks()}
        </nav>
        <div className="border-t border-line-dark pt-5">{accountBlock}</div>
      </aside>

      <div className="min-w-0">
        {/* Mobile top bar: menu button and panel both on the right. */}
        <header className="sticky top-0 z-40 bg-navy text-white shadow-md lg:hidden">
          <div className="flex items-center gap-3 px-5 py-3">
            <Link to="/" aria-label={t("nav.homeAria")} className="text-white">
              <Logo />
            </Link>
            <span className="ml-2 hidden text-sm font-semibold text-cloud-muted sm:block">
              {spaceLabel}
            </span>
            <button
              type="button"
              className="ml-auto flex min-h-11 min-w-11 items-center justify-center text-white"
              aria-expanded={menuOpen}
              aria-controls="menu-espace"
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
          {menuOpen && (
            <nav
              id="menu-espace"
              aria-label={t("dash.menu")}
              className="border-t border-line-dark px-5 py-4"
            >
              <div className="ml-auto max-w-sm text-right">
                {sectionLinks(() => setMenuOpen(false))}
                <div className="mt-4 border-t border-line-dark pt-4 text-left">
                  {accountBlock}
                </div>
              </div>
            </nav>
          )}
        </header>

        <main className="w-full">{children}</main>
      </div>
    </div>
  );
}
