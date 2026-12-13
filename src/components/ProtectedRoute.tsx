import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { homePathForRole } from "../lib/roles";
import type { ProfileRole } from "../lib/types";
import { Alert, Eyebrow, Spinner, btnPrimary, btnSecondary } from "./ui";
import { ApiUnavailable } from "../pages/ApiUnavailable";

/**
 * Guards a role area. This is only navigation comfort: the real
 * protection is in the Express API, which checks the role and the
 * agency scope on every request.
 */
export function ProtectedRoute({ allowed }: { allowed: ProfileRole[] }) {
  const { loading, apiReachable, user, profile, refresh, signOut } = useAuth();
  const location = useLocation();

  if (!apiReachable && !user) return <ApiUnavailable />;
  if (loading)
    return (
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
        <Spinner label="Vérification de votre session…" />
      </div>
    );

  if (!user) {
    return (
      <Navigate to="/connexion" replace state={{ from: location.pathname }} />
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-12 sm:px-8">
        <Eyebrow>Session</Eyebrow>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-green-deep">Profil introuvable</h1>
        <Alert kind="error">
          Votre compte est connecté, mais votre profil n'a pas pu être
          chargé. Vérifiez que l'API est démarrée, puis réessayez.
        </Alert>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => void refresh()}
            className={btnPrimary}
          >
            Réessayer
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className={btnSecondary}
          >
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  if (!allowed.includes(profile.role)) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-12 sm:px-8">
        <Eyebrow>Session</Eyebrow>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-green-deep">Accès réservé</h1>
        <Alert kind="info">
          Cette page n'est pas accessible avec votre rôle actuel.
        </Alert>
        <Link
          to={homePathForRole(profile.role)}
          className={btnPrimary}
        >
          Aller à mon espace
        </Link>
      </div>
    );
  }

  return <Outlet />;
}
