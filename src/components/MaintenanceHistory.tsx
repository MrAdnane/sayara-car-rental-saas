import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Field,
  SelectField,
  Spinner,
  btnDanger,
  btnQuiet,
  btnSecondary,
} from "./ui";
import { formatMad, toDateInputValue } from "../lib/catalogue";
import {
  MAINTENANCE_RECORD_TYPES,
  formatDocumentDate,
  maintenanceDueLabel,
  maintenanceTypeLabel,
  validateMaintenanceRecordForm,
  type MaintenanceRecordFormValues,
} from "../lib/fleet";
import {
  createMaintenanceRecord,
  deleteMaintenanceRecord,
  fetchMaintenanceHistory,
  updateMaintenanceRecord,
} from "../lib/fleetApi";
import type { AgencyVehicle, MaintenanceRecord } from "../lib/types";
import { useLanguage } from "../i18n/LanguageContext";
import {
  localeFor,
  type Lang,
  type MessageKey,
  type TranslateVars,
} from "../lib/i18n";

/**
 * Maintenance history of one vehicle (v1.1): completed work with
 * next-due km/date. Rendered inside the fleet panel, clearly
 * separated from the future maintenance BLOCKS below it: history
 * never hides the vehicle, blocks do. The API computes the due
 * state; recording a newer record of the same type supersedes the
 * old alert.
 */

function emptyForm(vehicle: AgencyVehicle): MaintenanceRecordFormValues {
  return {
    service_date: toDateInputValue(new Date()),
    type: "oil_change",
    odometer_km: String(vehicle.mileage_km || ""),
    provider: "",
    cost: "",
    notes: "",
    next_due_km: "",
    next_due_date: "",
  };
}

function formFromRecord(
  record: MaintenanceRecord,
): MaintenanceRecordFormValues {
  return {
    service_date: record.service_date,
    type: record.type,
    odometer_km: String(record.odometer_km),
    provider: record.provider,
    cost: record.cost === null ? "" : String(record.cost),
    notes: record.notes,
    next_due_km: record.next_due_km === null ? "" : String(record.next_due_km),
    next_due_date: record.next_due_date ?? "",
  };
}

function dueBadgeClass(record: MaintenanceRecord): string {
  switch (record.due.status) {
    case "overdue":
      return "border-danger/50 bg-danger-bg text-danger";
    case "due_soon":
      return "border-amber bg-warning-bg text-ink";
    default:
      return "border-line bg-success-bg text-heading";
  }
}

function nextDueText(
  record: MaintenanceRecord,
  lang: Lang,
  t: (key: MessageKey, vars?: TranslateVars) => string,
): string | null {
  const parts: string[] = [];
  if (record.next_due_km !== null) {
    parts.push(
      t("fleet.historyAtKm", {
        count: new Intl.NumberFormat(localeFor(lang)).format(
          record.next_due_km,
        ),
      }),
    );
  }
  if (record.next_due_date) {
    parts.push(formatDocumentDate(record.next_due_date, lang));
  }
  if (parts.length === 0) return null;
  return t("fleet.historyNextDue", { due: parts.join(" · ") });
}

export function MaintenanceHistory({
  vehicle,
  onChanged,
}: {
  vehicle: AgencyVehicle;
  /** Reload fleet + alerts after a change (mileage may have moved). */
  onChanged: () => Promise<void>;
}) {
  const { lang, t } = useLanguage();
  const [records, setRecords] = useState<MaintenanceRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<MaintenanceRecordFormValues>(() =>
    emptyForm(vehicle),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof MaintenanceRecordFormValues, string>>
  >({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchMaintenanceHistory(vehicle.id);
      setRecords(data.records);
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : t("fleet.historyLoadError"),
      );
      setRecords([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  function set<K extends keyof MaintenanceRecordFormValues>(
    key: K,
    value: MaintenanceRecordFormValues[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function run(action: () => Promise<{ records: MaintenanceRecord[] }>) {
    setBusy(true);
    setError(null);
    try {
      const data = await action();
      setRecords(data.records);
      await onChanged();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : t("client.actionError"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateMaintenanceRecordForm(form, new Date(), lang);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;
    await run(async () => {
      const data = editingId
        ? await updateMaintenanceRecord(vehicle.id, editingId, form)
        : await createMaintenanceRecord(vehicle.id, form);
      setEditingId(null);
      setForm(emptyForm(vehicle));
      return data;
    });
  }

  const prefix = `hist-${vehicle.id}`;

  return (
    <div>
      <h4 className="mt-8 font-display text-lg font-extrabold tracking-tight text-heading">
        {t("fleet.historyTitle")}
      </h4>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
        {t("fleet.historyNote")}
      </p>

      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      {records === null ? (
        <div className="mt-4">
          <Spinner label={t("fleet.historyLoading")} />
        </div>
      ) : records.length === 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {t("fleet.historyEmpty")}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {records.map((record) => {
            const dueLabel = maintenanceDueLabel(record, lang);
            const nextDue = nextDueText(record, lang, t);
            return (
              <li
                key={record.id}
                className="border-t border-line pt-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="font-semibold text-ink">
                    {maintenanceTypeLabel(record.type, lang)}
                  </span>
                  <span className="text-muted">
                    {formatDocumentDate(record.service_date, lang)} ·{" "}
                    {new Intl.NumberFormat(localeFor(lang)).format(
                      record.odometer_km,
                    )}{" "}
                    km
                    {record.provider
                      ? ` · ${t("fleet.historyByProvider", { provider: record.provider })}`
                      : ""}
                    {record.cost !== null
                      ? ` · ${formatMad(record.cost, lang)}`
                      : ""}
                  </span>
                  {dueLabel && (
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${dueBadgeClass(record)}`}
                    >
                      {dueLabel}
                    </span>
                  )}
                </div>
                {nextDue && record.is_latest_for_type && (
                  <p className="mt-0.5 text-sm text-muted">{nextDue}</p>
                )}
                {record.notes && (
                  <p className="mt-0.5 text-sm text-muted">{record.notes}</p>
                )}
                {confirmDeleteId === record.id ? (
                  <span className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-danger">
                      {t("fleet.historyDeleteConfirm", {
                        type: maintenanceTypeLabel(record.type, lang),
                        date: formatDocumentDate(record.service_date, lang),
                      })}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      className={btnDanger}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void run(() =>
                          deleteMaintenanceRecord(vehicle.id, record.id),
                        );
                      }}
                    >
                      {t("fleet.historyDeleteYes")}
                    </button>
                    <button
                      type="button"
                      className={btnQuiet}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      {t("fleet.keep")}
                    </button>
                  </span>
                ) : (
                  <span className="mt-1 flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      className={`${btnQuiet} text-sm`}
                      onClick={() => {
                        setEditingId(record.id);
                        setForm(formFromRecord(record));
                        setFormErrors({});
                      }}
                    >
                      {t("fleet.edit")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className={`${btnQuiet} text-sm`}
                      onClick={() => setConfirmDeleteId(record.id)}
                    >
                      {t("fleet.delete")}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form
        className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label={t("fleet.historyFormLabel", {
          brand: vehicle.brand,
          model: vehicle.model,
        })}
        onSubmit={handleSubmit}
      >
        <Field
          id={`${prefix}-date`}
          label={t("fleet.historyDate")}
          type="date"
          value={form.service_date}
          error={formErrors.service_date}
          onChange={(e) => set("service_date", e.target.value)}
        />
        <SelectField
          id={`${prefix}-type`}
          label={t("fleet.historyType")}
          value={form.type}
          onChange={(e) => set("type", e.target.value)}
        >
          {MAINTENANCE_RECORD_TYPES.map((type) => (
            <option key={type} value={type}>
              {maintenanceTypeLabel(type, lang)}
            </option>
          ))}
        </SelectField>
        <Field
          id={`${prefix}-km`}
          label={t("fleet.historyOdometer")}
          type="number"
          inputMode="numeric"
          min={0}
          value={form.odometer_km}
          error={formErrors.odometer_km}
          onChange={(e) => set("odometer_km", e.target.value)}
        />
        <Field
          id={`${prefix}-provider`}
          label={t("fleet.historyProvider")}
          value={form.provider}
          placeholder={t("fleet.historyProviderPlaceholder")}
          onChange={(e) => set("provider", e.target.value)}
        />
        <Field
          id={`${prefix}-cost`}
          label={t("fleet.historyCost")}
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={form.cost}
          error={formErrors.cost}
          onChange={(e) => set("cost", e.target.value)}
        />
        <Field
          id={`${prefix}-next-km`}
          label={t("fleet.historyNextKm")}
          type="number"
          inputMode="numeric"
          min={0}
          value={form.next_due_km}
          error={formErrors.next_due_km}
          onChange={(e) => set("next_due_km", e.target.value)}
        />
        <Field
          id={`${prefix}-next-date`}
          label={t("fleet.historyNextDate")}
          type="date"
          value={form.next_due_date}
          error={formErrors.next_due_date}
          onChange={(e) => set("next_due_date", e.target.value)}
        />
        <Field
          id={`${prefix}-notes`}
          label={t("fleet.historyNotes")}
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <button type="submit" disabled={busy} className={btnSecondary}>
            {busy
              ? t("fleet.historySaving")
              : editingId
                ? t("fleet.historySave")
                : t("fleet.historyAdd")}
          </button>
          {editingId && (
            <button
              type="button"
              className={btnQuiet}
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm(vehicle));
                setFormErrors({});
              }}
            >
              {t("common.cancel")}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
