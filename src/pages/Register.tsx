import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import {
  authErrorMessage,
  normalizePhone,
  validateRegister,
  type FieldErrors,
} from "../lib/validation";
import { Alert, Eyebrow, Field, btnPrimary } from "../components/ui";
import { AuthShell } from "../components/AuthShell";
import { ApiUnavailable } from "./ApiUnavailable";

export function Register() {
  const { apiReachable, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!apiReachable) return <ApiUnavailable />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const fieldErrors = validateRegister({ fullName, email, password, phone });
    setErrors(fieldErrors);
    setFormError(null);
    if (Object.keys(fieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      // The API always creates a client account and returns a token:
      // no e-mail confirmation step in this stack.
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() ? normalizePhone(phone) : null,
      });
      navigate(from ?? "/espace-client", { replace: true });
    } catch (error) {
      setFormError(
        authErrorMessage(error instanceof Error ? error.message : ""),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <Eyebrow>Un compte, toutes les agences</Eyebrow>
      <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-green-deep">
        Créer un compte client
      </h1>
      <p className="mt-2 text-muted">
        Un seul compte pour réserver chez toutes les agences partenaires.
        Les agences créent aussi un compte ici, puis demandent leur
        adhésion depuis leur espace.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {formError && <Alert kind="error">{formError}</Alert>}
        <Field
          id="fullName"
          label="Nom complet"
          type="text"
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          error={errors.fullName}
        />
        <Field
          id="email"
          label="Adresse e-mail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <Field
          id="phone"
          label="Téléphone (optionnel)"
          type="tel"
          autoComplete="tel"
          placeholder="0612345678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={errors.phone}
        />
        <Field
          id="password"
          label="Mot de passe"
          type="password"
          autoComplete="new-password"
          required
          hint="8 caractères minimum."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <button
          type="submit"
          disabled={submitting}
          className={`${btnPrimary} w-full`}
        >
          {submitting ? "Création du compte…" : "Créer mon compte"}
        </button>
      </form>

      <p className="mt-5 text-sm text-muted">
        Déjà un compte ?{" "}
        <Link to="/connexion" state={from ? { from } : undefined} className="font-semibold text-green underline decoration-sand decoration-2 underline-offset-4">
          Se connecter
        </Link>
      </p>
    </AuthShell>
  );
}
