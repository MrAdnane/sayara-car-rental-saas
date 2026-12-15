import { useState, type FormEvent } from "react";
import { formatMad } from "../lib/catalogue";
import { localeFor } from "../lib/i18n";
import {
  FUEL_LEVELS,
  PAYMENT_METHODS,
  canRecordPayment,
  fuelLevelLabel,
  inspectionInputFromForm,
  paymentMethodLabel,
  paymentStatusLabel,
  validateInspectionForm,
  validatePaymentForm,
  type InspectionFormErrors,
  type InspectionFormValues,
  type InspectionInput,
  type PaymentFormErrors,
  type PaymentFormValues,
} from "../lib/rental";
import { correctInspection, recordPayment } from "../lib/rentalApi";
import { formatReservationDate } from "../lib/reservations";
import type { Inspection, Reservation } from "../lib/types";
import { useLanguage } from "../i18n/LanguageContext";
import {
  Alert,
  Field,
  SelectField,
  btnPrimary,
  btnQuiet,
  btnSecondary,
  inputClass,
} from "./ui";

/**
 * Phase 9 blocks inside a reservation card: the pickup/return
 * inspections and the manual payments. The agency records and
 * corrects; the client reads the same facts on their own card.
 * No online payment is claimed anywhere: money is received at the
 * agency and recorded here by hand.
 */

function formatKm(value: number, lang: "fr" | "en"): string {
  return new Intl.NumberFormat(localeFor(lang)).format(value);
}

// ---------------------------------------------------------------------
// Inspection form (pickup, return, correction)
// ---------------------------------------------------------------------

interface InspectionFormProps {
  idPrefix: string;
  title: string;
  type: "pickup" | "return";
  initial?: Inspection | null;
  pickupOdometer: number | null;
  returnOdometer: number | null;
  submitLabel: string;
  busy: boolean;
  onSubmit: (input: InspectionInput) => Promise<void>;
  onCancel: () => void;
}

export function InspectionForm({
  idPrefix,
  title,
  type,
  initial,
  pickupOdometer,
  returnOdometer,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: InspectionFormProps) {
  const { lang, t } = useLanguage();
  const [values, setValues] = useState<InspectionFormValues>({
    odometer_km:
      initial?.odometer_km !== null && initial?.odometer_km !== undefined
        ? String(initial.odometer_km)
        : "",
    fuel_level: initial?.fuel_level ?? "full",
    notes: initial?.notes ?? "",
  });
  const [errors, setErrors] = useState<InspectionFormErrors>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateInspectionForm(
      values,
      lang,
      pickupOdometer,
      type,
      returnOdometer,
    );
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstId = nextErrors.odometer_km
        ? `${idPrefix}-km`
        : `${idPrefix}-notes`;
      const target = event.currentTarget.querySelector<HTMLElement>(
        `#${CSS.escape(firstId)}`,
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    await onSubmit(inspectionInputFromForm(values));
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 rounded-xl border border-line bg-cloud p-4"
      aria-label={title}
    >
      <h4 className="font-display text-base font-extrabold tracking-tight text-heading">
        {title}
      </h4>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field
          id={`${idPrefix}-km`}
          label={t("inspection.odometer")}
          type="number"
          inputMode="numeric"
          min={0}
          max={2_000_000}
          step={1}
          value={values.odometer_km}
          error={errors.odometer_km}
          onChange={(e) =>
            setValues({ ...values, odometer_km: e.target.value })
          }
        />
        <SelectField
          id={`${idPrefix}-fuel`}
          label={t("inspection.fuel")}
          value={values.fuel_level}
          onChange={(e) =>
            setValues({
              ...values,
              fuel_level: e.target.value as InspectionFormValues["fuel_level"],
            })
          }
        >
          {FUEL_LEVELS.map((level) => (
            <option key={level} value={level}>
              {fuelLevelLabel(level, lang)}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="mt-4">
        <label
          htmlFor={`${idPrefix}-notes`}
          className="mb-1.5 block text-sm font-semibold text-ink"
        >
          {t("inspection.notes")}
        </label>
        <textarea
          id={`${idPrefix}-notes`}
          rows={2}
          maxLength={500}
          value={values.notes}
          placeholder={t("inspection.notesPlaceholder")}
          aria-invalid={errors.notes ? true : undefined}
          className={inputClass}
          onChange={(e) => setValues({ ...values, notes: e.target.value })}
        />
        {errors.notes && (
          <p className="mt-1.5 text-sm font-medium text-danger">
            {errors.notes}
          </p>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}>
          {submitLabel}
        </button>
        <button type="button" onClick={onCancel} className={btnQuiet}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------
// Inspections summary (+ agency correction)
// ---------------------------------------------------------------------

interface InspectionsBlockProps {
  reservation: Reservation;
  actor: "client" | "agency";
  busy: boolean;
  onChanged?: () => Promise<void>;
}

export function InspectionsBlock({
  reservation,
  actor,
  busy,
  onChanged,
}: InspectionsBlockProps) {
  const { lang, t } = useLanguage();
  const [correcting, setCorrecting] = useState<"pickup" | "return" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { pickup, return: returnInspection } = reservation.inspections;
  if (!pickup && !returnInspection) return null;

  const drivenKm =
    pickup?.odometer_km !== null &&
    pickup?.odometer_km !== undefined &&
    returnInspection?.odometer_km !== null &&
    returnInspection?.odometer_km !== undefined
      ? returnInspection.odometer_km - pickup.odometer_km
      : null;

  function canCorrect(type: "pickup" | "return"): boolean {
    if (actor !== "agency") return false;
    if (type === "pickup") {
      return (
        reservation.status === "in_progress" ||
        reservation.status === "completed"
      );
    }
    return reservation.status === "completed";
  }

  async function handleCorrection(
    type: "pickup" | "return",
    input: InspectionInput,
  ) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await correctInspection(reservation.id, type, input);
      setCorrecting(null);
      setNotice(t("inspection.saved"));
      await onChanged?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : t("inspection.saveError"),
      );
    } finally {
      setSaving(false);
    }
  }

  function inspectionLine(
    type: "pickup" | "return",
    inspection: Inspection | null,
  ) {
    if (!inspection) return null;
    return (
      <div
        key={type}
        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
      >
        <dt className="text-muted">
          {type === "pickup" ? t("inspection.pickup") : t("inspection.return")}
        </dt>
        <dd className="font-medium text-ink">
          {inspection.odometer_km !== null &&
            t("inspection.odometerValue", {
              count: formatKm(inspection.odometer_km, lang),
            })}
          {inspection.fuel_level &&
            ` · ${fuelLevelLabel(inspection.fuel_level, lang)}`}
          {inspection.notes ? ` · ${inspection.notes}` : ""}
          {canCorrect(type) && correcting !== type && (
            <button
              type="button"
              disabled={busy || saving}
              onClick={() => {
                setCorrecting(type);
                setError(null);
                setNotice(null);
              }}
              className="ml-3 inline-flex min-h-11 items-center font-medium text-ink underline decoration-line decoration-2 underline-offset-4 transition hover:decoration-amber disabled:opacity-55"
            >
              {t("inspection.correct")}
            </button>
          )}
        </dd>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-line bg-cloud p-4">
      <h4 className="text-[0.72rem] font-bold uppercase tracking-[0.16em] text-muted">
        {t("inspection.title")}
      </h4>
      {notice && (
        <div className="mt-3">
          <Alert kind="success">{notice}</Alert>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <dl className="mt-2 space-y-1 text-sm">
        {inspectionLine("pickup", pickup)}
        {inspectionLine("return", returnInspection)}
        {drivenKm !== null && drivenKm >= 0 && (
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted">{t("inspection.distance")}</dt>
            <dd className="font-medium text-ink">
              {t("inspection.driven", { count: formatKm(drivenKm, lang) })}
            </dd>
          </div>
        )}
      </dl>
      {correcting && (
        <InspectionForm
          idPrefix={`insp-${reservation.id}-${correcting}`}
          title={
            correcting === "pickup"
              ? t("inspection.correctPickup")
              : t("inspection.correctReturn")
          }
          type={correcting}
          initial={correcting === "pickup" ? pickup : returnInspection}
          pickupOdometer={pickup?.odometer_km ?? null}
          returnOdometer={returnInspection?.odometer_km ?? null}
          submitLabel={t("inspection.saveCorrection")}
          busy={busy || saving}
          onSubmit={(input) => handleCorrection(correcting, input)}
          onCancel={() => setCorrecting(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Payments summary + agency recording form
// ---------------------------------------------------------------------

interface PaymentsBlockProps {
  reservation: Reservation;
  actor: "client" | "agency";
  busy: boolean;
  onChanged?: () => Promise<void>;
}

export function PaymentsBlock({
  reservation,
  actor,
  busy,
  onChanged,
}: PaymentsBlockProps) {
  const { lang, t } = useLanguage();
  const [showForm, setShowForm] = useState(false);
  const [values, setValues] = useState<PaymentFormValues>({
    amount: "",
    method: "cash",
    paid_at: "",
  });
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const showBlock =
    reservation.payments.length > 0 ||
    canRecordPayment(reservation.status) ||
    reservation.payment_status !== "unpaid";
  if (!showBlock) return null;

  const canRecord =
    actor === "agency" &&
    canRecordPayment(reservation.status) &&
    reservation.balance_due > 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validatePaymentForm(
      values,
      reservation.balance_due,
      lang,
      (amount) => formatMad(amount, lang),
    );
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstId = nextErrors.amount
        ? `pay-${reservation.id}-amount`
        : `pay-${reservation.id}-date`;
      const target = event.currentTarget.querySelector<HTMLElement>(
        `#${CSS.escape(firstId)}`,
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await recordPayment(reservation.id, values);
      setShowForm(false);
      setValues({ amount: "", method: "cash", paid_at: "" });
      setNotice(t("payment.saved"));
      await onChanged?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : t("payment.saveError"),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-line bg-cloud p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h4 className="text-[0.72rem] font-bold uppercase tracking-[0.16em] text-muted">
          {t("payment.title")}
        </h4>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              reservation.payment_status === "paid"
                ? "bg-success"
                : reservation.payment_status === "deposit_paid"
                  ? "bg-amber"
                  : "bg-muted"
            }`}
          />
          {paymentStatusLabel(reservation.payment_status, lang)}
        </span>
      </div>

      {notice && (
        <div className="mt-3">
          <Alert kind="success">{notice}</Alert>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      <dl className="mt-2 space-y-1 text-sm">
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">{t("payment.paidTotal")}</dt>
          <dd className="font-medium text-ink">
            {formatMad(reservation.paid_total, lang)}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">{t("payment.balance")}</dt>
          <dd className="font-bold text-blue-ink">
            {formatMad(reservation.balance_due, lang)}
          </dd>
        </div>
      </dl>

      {reservation.payments.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t("payment.none")}</p>
      ) : (
        <ul className="mt-3 space-y-1 text-sm">
          {reservation.payments.map((payment) => (
            <li
              key={payment.id}
              className="flex flex-wrap justify-between gap-x-4"
            >
              <span className="text-muted">
                {paymentMethodLabel(payment.method, lang)}
                {payment.paid_at
                  ? ` · ${formatReservationDate(payment.paid_at, lang)}`
                  : ""}
              </span>
              <span className="font-medium text-ink">
                {formatMad(payment.amount, lang)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-sm text-muted">{t("payment.manualNote")}</p>

      {canRecord && !showForm && (
        <button
          type="button"
          disabled={busy || saving}
          onClick={() => {
            setShowForm(true);
            setError(null);
            setNotice(null);
            setValues({
              amount: String(reservation.balance_due),
              method: "cash",
              paid_at: "",
            });
          }}
          className={`${btnSecondary} mt-3`}
        >
          {t("payment.record")}
        </button>
      )}

      {canRecord && showForm && (
        <form
          onSubmit={handleSubmit}
          className="mt-4"
          aria-label={t("payment.record")}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              id={`pay-${reservation.id}-amount`}
              label={t("payment.amount")}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={values.amount}
              error={errors.amount}
              onChange={(e) => setValues({ ...values, amount: e.target.value })}
            />
            <SelectField
              id={`pay-${reservation.id}-method`}
              label={t("payment.method")}
              value={values.method}
              onChange={(e) =>
                setValues({
                  ...values,
                  method: e.target.value as PaymentFormValues["method"],
                })
              }
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {paymentMethodLabel(method, lang)}
                </option>
              ))}
            </SelectField>
            <Field
              id={`pay-${reservation.id}-date`}
              label={t("payment.date")}
              type="date"
              value={values.paid_at}
              error={errors.paid_at}
              hint={t("payment.dateHint")}
              onChange={(e) => setValues({ ...values, paid_at: e.target.value })}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="submit" disabled={busy || saving} className={btnPrimary}>
              {saving ? t("payment.saving") : t("payment.save")}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className={btnQuiet}
            >
              {t("common.cancel")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
