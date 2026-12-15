import type { ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { LanguageToggle, useLanguage } from "../i18n/LanguageContext";
import { ThemeToggle } from "../theme/ThemeContext";
import { homePathForRole } from "../lib/roles";
import type { ProfileRole } from "../lib/types";
import { Alert, Eyebrow, Spinner, btnPrimary, btnSecondary } from "./ui";
import { Logo } from "./Logo";
import { ApiUnavailable } from "../pages/ApiUnavailable";

/**
 * Guards a role area. This is only navigation comfort: the real
 * protection is in the Express API, which checks the role and the
 * agency scope on every request.
 */
export function ProtectedRoute({ allowed }: { allowed: ProfileRole[] }) {
  const { loading, apiReachable, user, profile, refresh, signOut } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  if (!apiReachable && !user) return <ApiUnavailable />;

  const shell = (children: ReactNode) => (
    <div className="min-h-screen bg-cloud">
      <header className="bg-navy text-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-3.5 sm:px-8">
          <Link to="/" aria-label={t("nav.homeAria")} className="text-white">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-12 sm:px-8">
        {children}
      </div>
    </div>
  );

  if (loading) return shell(<Spinner label={t("session.checking")} />);

  if (!user) {
    return (
      <Navigate to="/connexion" replace state={{ from: location.pathname }} />
    );
  }

  if (!profile) {
    return shell(
      <>
        <Eyebrow>{t("session.eyebrow")}</Eyebrow>
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-heading">
          {t("session.profileMissing")}
        </h1>
        <Alert kind="error">{t("session.profileMissingText")}</Alert>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void refresh()}
            className={btnPrimary}
          >
            {t("common.retry")}
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className={btnSecondary}
          >
            {t("nav.logout")}
          </button>
        </div>
      </>,
    );
  }

  if (!allowed.includes(profile.role)) {
    return shell(
      <>
        <Eyebrow>{t("session.eyebrow")}</Eyebrow>
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-heading">
          {t("session.reserved")}
        </h1>
        <Alert kind="info">{t("session.reservedText")}</Alert>
        <Link to={homePathForRole(profile.role)} className={btnPrimary}>
          {t("session.goSpace")}
        </Link>
      </>,
    );
  }

  return <Outlet />;
}
