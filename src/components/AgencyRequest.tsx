import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { apiFetch } from "../lib/api";
import { normalizePhone, validateAgencyRequest, type FieldErrors } from "../lib/validation";
import { Alert, Field, StatusBadge, btnPrimary } from "./ui";

/**
 * "Devenir agence partenaire": POST /api/agences/demande creates a
 * pending agency (agency + owner membership + branch + settings in
 * one transaction). If the user already belongs to an agency, its
 * real status is shown instead of the form.
 */
export function AgencyRequest() {
  const { membership, refresh } = useAuth();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (membership?.agency) {
    const agency = membership.agency;
    return (
      <section className="border border-line bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-green-deep">Votre agence</h2>
          <StatusBadge status={agency.status} />
        </div>
        <p className="mt-2 text-muted">
          <strong>{agency.name}</strong> — {agency.city} (
          {membership.role === "owner" ? "propriétaire" : "agent"})
        </p>
        {agency.status === "pending" && (
          <p className="mt-2 text-sm text-muted">
            Votre demande est en attente de validation par
            l'administration de la plateforme. Vous pourrez gérer votre
            flotte dès l'approbation.
          </p>
        )}
        {agency.status === "approved" && (
          <p className="mt-2 text-sm text-muted">
            Votre agence est approuvée.{" "}
            <Link to="/espace-agence" className="font-semibold text-green underline decoration-sand decoration-2 underline-offset-4">
              Ouvrir l'espace agence
            </Link>
          </p>
        )}
        {agency.status === "suspended" && (
          <p className="mt-2 text-sm text-muted">
            Votre agence est suspendue et n'apparaît plus dans le
            catalogue public. Contactez l'administration de la plateforme.
          </p>
        )}
      </section>
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const fieldErrors = validateAgencyRequest({ name, city, phone });
    setErrors(fieldErrors);
    setFormError(null);
    if (Object.keys(fieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      await apiFetch("/api/agences/demande", {
        method: "POST",
        body: {
          name: name.trim(),
          city: city.trim(),
          phone: normalizePhone(phone),
        },
      });
      await refresh();
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "La demande n'a pas pu être envoyée. Réessayez dans un instant.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="border border-line bg-surface p-6 sm:p-8">
      <h2 className="font-display text-2xl font-semibold tracking-tight text-green-deep">Devenir agence partenaire</h2>
      <p className="mt-1 text-sm text-muted">
        Vous gérez une agence de location ? Envoyez votre demande :
        elle sera validée par l'administration avant l'ouverture de
        votre espace agence.
      </p>
      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
        {formError && <Alert kind="error">{formError}</Alert>}
        <Field
          id="agency-name"
          label="Nom de l'agence"
          type="text"
          autoComplete="organization"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="agency-city"
            label="Ville"
            type="text"
            autoComplete="address-level2"
            required
            value={city}
            onChange={(e) => setCity(e.target.value)}
            error={errors.city}
          />
          <Field
            id="agency-phone"
            label="Téléphone de l'agence"
            type="tel"
            autoComplete="tel"
            placeholder="0612345678"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={errors.phone}
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className={btnPrimary}
        >
          {submitting ? "Envoi de la demande…" : "Envoyer la demande"}
        </button>
      </form>
    </section>
  );
}
