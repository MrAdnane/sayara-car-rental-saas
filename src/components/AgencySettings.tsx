import { useEffect, useState, type FormEvent } from "react";
import { Alert, Field, Spinner, btnPrimary } from "./ui";
import { useLanguage } from "../i18n/LanguageContext";
import {
  SETTINGS_BOUNDS,
  settingsFormFromSettings,
  validateSettingsForm,
  type SettingsFormErrors,
  type SettingsFormValues,
  type SettingsNumberKey,
} from "../lib/agencySettings";
import {
  fetchAgencySettings,
  updateAgencySettings,
} from "../lib/agencySettingsApi";
import type { MessageKey } from "../lib/i18n";

// Field order = reading order in the form; also the order used to
// focus the first validation error (v0.9.1 pattern).
const FIELD_IDS: Record<SettingsNumberKey, string> = {
  hold_expiry_hours: "param-blocage",
  buffer_minutes: "param-delai",
  min_driver_age: "param-age",
  min_license_years: "param-permis",
  included_km_per_day: "param-km-inclus",
  extra_km_price: "param-km-sup",
  cancellation_free_hours: "param-annulation",
  deposit_default: "param-caution",
};

/**
 * Agency settings (Phase 7): the rules that drive catalogue
 * availability and new bookings. Values come from the API and are
 * saved back through it; existing reservations keep their snapshot.
 */
export function AgencySettings({ readOnly = false }: { readOnly?: boolean }) {
  const { lang, t } = useLanguage();
  const [values, setValues] = useState<SettingsFormValues | null>(null);
  const [errors, setErrors] = useState<SettingsFormErrors>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchAgencySettings()
      .then((settings) => {
        if (!cancelled) setValues(settingsFormFromSettings(settings));
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : t("settings.loadError"),
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // Load once; labels re-translate without refetching values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function set<K extends keyof SettingsFormValues>(
    key: K,
    value: SettingsFormValues[K],
  ) {
    setSaved(false);
    setValues((current) => (current ? { ...current, [key]: value } : current));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!values) return;
    const form = event.currentTarget;
    const nextErrors = validateSettingsForm(values, lang);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = (
        Object.keys(FIELD_IDS) as SettingsNumberKey[]
      ).find((key) => nextErrors[key]);
      const target = firstKey
        ? form.querySelector<HTMLElement>(`#${FIELD_IDS[firstKey]}`)
        : null;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    setApiError(null);
    setSaved(false);
    try {
      const settings = await updateAgencySettings(values);
      // Show exactly what the API stored (rounding included).
      setValues(settingsFormFromSettings(settings));
      setSaved(true);
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : t("settings.saveError"),
      );
      requestAnimationFrame(() => {
        const alert = form.querySelector<HTMLElement>('[role="alert"]');
        alert?.scrollIntoView({ behavior: "smooth", block: "center" });
        alert?.focus({ preventScroll: true });
      });
    } finally {
      setBusy(false);
    }
  }

  function numberField(
    key: SettingsNumberKey,
    labelKey: MessageKey,
    hintKey?: MessageKey,
  ) {
    if (!values) return null;
    const bounds = SETTINGS_BOUNDS[key];
    return (
      <Field
        id={FIELD_IDS[key]}
        label={t(labelKey)}
        type="number"
        inputMode={bounds.integer ? "numeric" : "decimal"}
        min={bounds.min}
        max={bounds.max}
        step={bounds.integer ? 1 : "0.01"}
        value={values[key]}
        disabled={readOnly}
        error={errors[key]}
        hint={hintKey ? t(hintKey) : undefined}
        onChange={(e) => set(key, e.target.value)}
      />
    );
  }

  return (
    <section aria-labelledby="parametres-agence" className="scroll-mt-24">
      <h2
        id="parametres-agence"
        className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
      >
        {t("settings.title")}
      </h2>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
        {t("settings.note")}
        {readOnly ? ` ${t("settings.readOnlyNote")}` : ""}
      </p>

      {loadError ? (
        <div className="mt-5">
          <Alert kind="error">{loadError}</Alert>
        </div>
      ) : !values ? (
        <div className="mt-5">
          <Spinner label={t("settings.loading")} />
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="mt-5 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
          aria-label={t("settings.title")}
        >
          {apiError && (
            <div className="mb-5">
              <Alert kind="error">{apiError}</Alert>
            </div>
          )}
          {saved && (
            <div className="mb-5">
              <Alert kind="success">{t("settings.saved")}</Alert>
            </div>
          )}

          <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
            {t("settings.groupBookings")}
          </h3>
          <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={values.auto_confirm}
              onChange={(e) => set("auto_confirm", e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 accent-blue"
            />
            <span>
              <span className="font-semibold text-ink">
                {t("settings.autoConfirm")}
              </span>
              <span className="block text-sm leading-relaxed text-muted">
                {t("settings.autoConfirmHint")}
              </span>
            </span>
          </label>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {numberField("hold_expiry_hours", "settings.holdHours", "settings.holdHint")}
            {numberField("buffer_minutes", "settings.bufferMinutes", "settings.bufferHint")}
          </div>

          <h3 className="mt-8 font-display text-lg font-extrabold tracking-tight text-heading">
            {t("settings.groupConditions")}
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {numberField("min_driver_age", "settings.minAge")}
            {numberField("min_license_years", "settings.minLicense")}
            {numberField("included_km_per_day", "settings.includedKm")}
            {numberField("extra_km_price", "settings.extraKmPrice")}
            {numberField("cancellation_free_hours", "settings.cancellationHours")}
            {numberField("deposit_default", "settings.depositDefault", "settings.depositHint")}
          </div>

          {!readOnly && (
            <div className="mt-6">
              <button type="submit" disabled={busy} className={btnPrimary}>
                {busy ? t("settings.saving") : t("settings.save")}
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
