import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { homePathForRole } from "../lib/roles";
import {
  authErrorMessage,
  validateLogin,
  type FieldErrors,
} from "../lib/validation";
import { Alert, Eyebrow, Field, btnPrimary } from "../components/ui";
import { AuthShell } from "../components/AuthShell";
import { useLanguage } from "../i18n/LanguageContext";
import { ApiUnavailable } from "./ApiUnavailable";

export function Login() {
  const { apiReachable, user, profile, loading, login } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Already signed in (or just signed in): go to the role home screen.
  useEffect(() => {
    if (!loading && user && profile) {
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from ?? homePathForRole(profile.role), { replace: true });
    }
  }, [loading, user, profile, navigate, location.state]);

  if (!apiReachable) return <ApiUnavailable />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const fieldErrors = validateLogin(email, password, lang);
    setErrors(fieldErrors);
    setFormError(null);
    if (Object.keys(fieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      // On success, AuthContext holds the user and the effect above
      // redirects to the right space for the role.
    } catch (error) {
      setFormError(
        authErrorMessage(error instanceof Error ? error.message : "", lang),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <Eyebrow>{t("auth.welcomeBack")}</Eyebrow>
      <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-heading">{t("auth.loginTitle")}</h1>
      <p className="mt-2 text-muted">{t("auth.loginSubtitle")}</p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {formError && <Alert kind="error">{formError}</Alert>}
        <Field
          id="email"
          label={t("auth.email")}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <Field
          id="password"
          label={t("auth.password")}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <button
          type="submit"
          disabled={submitting}
          className={`${btnPrimary} w-full`}
        >
          {submitting ? t("auth.loggingIn") : t("nav.login")}
        </button>
      </form>

      <p className="mt-5 text-sm text-muted">
        {t("auth.noAccount")}{" "}
        <Link
          to="/inscription"
          state={
            (location.state as { from?: string } | null)?.from
              ? { from: (location.state as { from?: string }).from }
              : undefined
          }
          className="font-semibold text-heading underline decoration-amber decoration-2 underline-offset-4">
          {t("footer.createClient")}
        </Link>
      </p>
    </AuthShell>
  );
}
