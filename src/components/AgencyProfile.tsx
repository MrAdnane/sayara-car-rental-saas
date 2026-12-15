import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { updateAgencyProfile } from "../lib/rentalApi";
import { validateAgencyProfile, type FieldErrors } from "../lib/validation";
import { Alert, Field, btnPrimary } from "./ui";

/**
 * Agency name / city (Phase 9). Owner-only write: agents see the
 * values read-only with the reason. The slug never changes, and
 * after saving the AuthContext refreshes so the agency header and
 * the public catalogue show the new name.
 */
export function AgencyProfile({ readOnly }: { readOnly: boolean }) {
  const { membership, refresh } = useAuth();
  const { lang, t } = useLanguage();
  const agency = membership?.agency ?? null;
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (agency) {
      setName(agency.name);
      setCity(agency.city);
    }
    // Seed once per agency; a refresh after save re-seeds the same
    // values the API stored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agency?.id]);

  if (!agency) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateAgencyProfile({ name, city }, lang);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstId = nextErrors.name ? "agence-nom" : "agence-ville";
      const target = event.currentTarget.querySelector<HTMLElement>(
        `#${firstId}`,
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    setApiError(null);
    setSaved(false);
    try {
      const updated = await updateAgencyProfile({ name, city });
      setName(updated.name);
      setCity(updated.city);
      await refresh();
      setSaved(true);
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : t("agencyProfile.saveError"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="profil-agence" className="scroll-mt-24">
      <h2
        id="profil-agence"
        className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
      >
        {t("agencyProfile.title")}
      </h2>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
        {t("agencyProfile.note")}
        {readOnly ? ` ${t("agencyProfile.readOnlyNote")}` : ""}
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-5 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
        aria-label={t("agencyProfile.title")}
      >
        {apiError && (
          <div className="mb-5">
            <Alert kind="error">{apiError}</Alert>
          </div>
        )}
        {saved && (
          <div className="mb-5">
            <Alert kind="success">{t("agencyProfile.saved")}</Alert>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="agence-nom"
            label={t("agencyProfile.name")}
            value={name}
            error={errors.name}
            disabled={readOnly}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
          />
          <Field
            id="agence-ville"
            label={t("agencyProfile.city")}
            value={city}
            error={errors.city}
            disabled={readOnly}
            onChange={(e) => {
              setCity(e.target.value);
              setSaved(false);
            }}
          />
        </div>
        <p className="mt-3 text-sm text-muted">
          {t("agencyProfile.slug", { slug: agency.slug })}
        </p>
        {!readOnly && (
          <div className="mt-5">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? t("agencyProfile.saving") : t("agencyProfile.save")}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
