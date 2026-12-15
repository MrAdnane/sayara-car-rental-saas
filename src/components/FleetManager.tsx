import { useState, type FormEvent } from "react";
import {
  Alert,
  Field,
  SelectField,
  Spinner,
  btnDanger,
  btnPrimary,
  btnQuiet,
  btnSecondary,
  btnSmallPrimary,
} from "./ui";
import { VehiclePhoto } from "./VehiclePhoto";
import { VehicleGalleryManager } from "./VehicleGallery";
import { MaintenanceHistory } from "./MaintenanceHistory";
import {
  formatMad,
  fuelLabel,
  transmissionLabel,
} from "../lib/catalogue";
import {
  documentBadgeLabel,
  maintenanceDueLabel,
  maintenanceTypeLabel,
  documentTypeLabel,
  expiryInfo,
  formatDocumentDate,
  formatMileage,
  validateMaintenanceForm,
  validateVehicleForm,
  vehicleStatusLabel,
  type MaintenanceFormValues,
  type VehicleFormErrors,
  type VehicleFormValues,
} from "../lib/fleet";
import {
  createMaintenance,
  createVehicle,
  deleteMaintenance,
  deleteVehicle,
  setVehiclePublished,
  updateVehicle,
  updateVehicleDocuments,
  type FleetResult,
} from "../lib/fleetApi";
import type { AgencyAlert, AgencyVehicle } from "../lib/types";
import { useLanguage } from "../i18n/LanguageContext";
import {
  categoryLabel,
  daysLabel,
  localeFor,
  translate,
  type Lang,
} from "../lib/i18n";

// ---------------------------------------------------------------------
// Alerts panel (top of the agency home). Computed by the API from
// document dates, publication state and maintenance blocks.
// ---------------------------------------------------------------------

function alertText(alert: AgencyAlert, lang: Lang): string {
  const vehicle = `${alert.vehicle_name} (${alert.plate_number})`;
  const document = alert.document_type
    ? documentTypeLabel(alert.document_type, lang)
    : "";
  switch (alert.type) {
    case "document_expired":
      return translate(lang, "fleet.alertExpired", {
        vehicle,
        document,
        date: formatDocumentDate(alert.expires_at ?? null, lang),
      });
    case "document_missing":
      return translate(lang, "fleet.alertMissing", { vehicle, document });
    case "document_expiring":
      return translate(lang, "fleet.alertExpiring", {
        vehicle,
        document,
        days: daysLabel(lang, alert.days_remaining ?? 0),
        date: formatDocumentDate(alert.expires_at ?? null, lang),
      });
    case "maintenance_overdue":
    case "maintenance_due_soon":
      return translate(
        lang,
        alert.type === "maintenance_overdue"
          ? "fleet.alertMaintenanceOverdue"
          : "fleet.alertMaintenanceDueSoon",
        {
          vehicle,
          type: alert.maintenance_type
            ? maintenanceTypeLabel(alert.maintenance_type, lang)
            : "",
          due:
            maintenanceDueLabel(
              {
                due: {
                  status:
                    alert.type === "maintenance_overdue"
                      ? "overdue"
                      : "due_soon",
                  km_remaining: alert.km_remaining ?? null,
                  days_remaining: alert.days_remaining ?? null,
                },
              },
              lang,
            ) ?? "",
        },
      );
    case "maintenance_upcoming":
      return translate(lang, "fleet.alertMaintenance", {
        vehicle,
        reason: alert.reason ?? "",
        from: formatDateTime(alert.starts_at!, lang),
        to: formatDateTime(alert.ends_at!, lang),
      });
    case "vehicle_unpublished":
      return translate(lang, "fleet.alertUnpublished", { vehicle });
  }
}

export function AgencyAlerts({ alerts }: { alerts: AgencyAlert[] | null }) {
  const { lang, t } = useLanguage();
  return (
    <section
      aria-labelledby="alertes-flotte"
      className="scroll-mt-24 rounded-2xl border border-line border-t-4 border-t-amber bg-surface p-5 shadow-sm sm:p-6"
    >
      <h2
        id="alertes-flotte"
        className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
      >
        {t("fleet.alertsTitle")}
      </h2>
      {alerts === null ? (
        <div className="mt-3">
          <Spinner label={t("fleet.loadingAlerts")} />
        </div>
      ) : alerts.length === 0 ? (
        <p className="mt-2 leading-relaxed text-muted">{t("fleet.noAlerts")}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {alerts.map((alert, index) => (
            <li
              key={`${alert.vehicle_id}-${alert.type}-${alert.document_type ?? alert.maintenance_id ?? index}`}
              className={`rounded-lg border-l-4 px-4 py-2.5 text-sm leading-relaxed ${
                alert.type === "document_expired" ||
                alert.type === "document_missing" ||
                alert.type === "maintenance_overdue"
                  ? "border-danger bg-danger-bg text-danger"
                  : "border-amber bg-warning-bg text-ink"
              }`}
            >
              {alertText(alert, lang)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function formatDateTime(value: string, lang: Lang = "fr"): string {
  return new Intl.DateTimeFormat(localeFor(lang), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

// ---------------------------------------------------------------------
// Add / edit form
// ---------------------------------------------------------------------

function emptyForm(branchId: string): VehicleFormValues {
  return {
    brand: "",
    model: "",
    year: String(new Date().getFullYear()),
    plate_number: "",
    branch_id: branchId,
    category_id: "",
    transmission: "manual",
    fuel: "diesel",
    seats: "5",
    mileage_km: "0",
    photo_url: "",
    daily_price: "",
    deposit: "5000",
    status: "active",
    published: false,
    insurance_expires_at: "",
    technical_inspection_expires_at: "",
  };
}

function formFromVehicle(vehicle: AgencyVehicle): VehicleFormValues {
  return {
    brand: vehicle.brand,
    model: vehicle.model,
    year: String(vehicle.year),
    plate_number: vehicle.plate_number,
    branch_id: vehicle.branch_id ?? "",
    category_id: vehicle.category_id ?? "",
    transmission: vehicle.transmission,
    fuel: vehicle.fuel,
    seats: String(vehicle.seats),
    mileage_km: String(vehicle.mileage_km),
    // Only an http(s) URL belongs in the URL field; an uploaded or
    // seeded primary photo stays untouched when this is left empty
    // (keepPhoto in fleetApi.updateVehicle).
    photo_url:
      vehicle.photo_url && /^https?:\/\//.test(vehicle.photo_url)
        ? vehicle.photo_url
        : "",
    daily_price: String(vehicle.daily_price),
    deposit: String(vehicle.deposit),
    status: vehicle.status,
    published: vehicle.published,
    insurance_expires_at: vehicle.documents.insurance.expires_at ?? "",
    technical_inspection_expires_at:
      vehicle.documents.technical_inspection.expires_at ?? "",
  };
}

function VehicleForm({
  fleet,
  initial,
  editing,
  onCancel,
  onSaved,
}: {
  fleet: FleetResult;
  initial: VehicleFormValues;
  editing: boolean;
  onCancel: () => void;
  onSaved: (values: VehicleFormValues) => Promise<void>;
}) {
  const { lang, t } = useLanguage();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<VehicleFormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof VehicleFormValues>(
    key: K,
    value: VehicleFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const nextErrors = validateVehicleForm(values, new Date(), lang);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      // Long form, save button at the bottom: bring the first error
      // into view and focus it, or the submit looks like a no-op.
      const fieldIds: Partial<Record<keyof VehicleFormValues, string>> = {
        brand: "veh-marque",
        model: "veh-modele",
        year: "veh-annee",
        plate_number: "veh-plaque",
        seats: "veh-places",
        mileage_km: "veh-km",
        daily_price: "veh-prix",
        deposit: "veh-caution",
        photo_url: "veh-photo",
        insurance_expires_at: "veh-assurance",
        technical_inspection_expires_at: "veh-controle",
      };
      const firstKey = (
        Object.keys(fieldIds) as (keyof VehicleFormValues)[]
      ).find((key) => nextErrors[key]);
      const target = firstKey
        ? form.querySelector<HTMLElement>(`#${fieldIds[firstKey]}`)
        : null;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    setApiError(null);
    try {
      await onSaved(values);
    } catch (error) {
      setApiError(
        error instanceof Error
          ? error.message
          : t("fleet.saveError"),
      );
      // The API error renders at the top of the long form; move
      // focus to it so it is seen and announced.
      requestAnimationFrame(() => {
        const alert = form.querySelector<HTMLElement>('[role="alert"]');
        alert?.scrollIntoView({ behavior: "smooth", block: "center" });
        alert?.focus({ preventScroll: true });
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-5 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
      aria-label={editing ? t("fleet.editVehicle") : t("fleet.addVehicle")}
    >
      <h3 className="font-display text-xl font-extrabold tracking-tight text-heading">
        {editing ? t("fleet.editVehicle") : t("fleet.addVehicle")}
      </h3>
      {apiError && (
        <div className="mt-4">
          <Alert kind="error">{apiError}</Alert>
        </div>
      )}
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="veh-marque" label={t("fleet.brand")} value={values.brand}
          error={errors.brand} placeholder={t("fleet.brandPlaceholder")}
          onChange={(e) => set("brand", e.target.value)} />
        <Field id="veh-modele" label={t("fleet.model")} value={values.model}
          error={errors.model} placeholder={t("fleet.modelPlaceholder")}
          onChange={(e) => set("model", e.target.value)} />
        <Field id="veh-annee" label={t("fleet.year")} type="number" inputMode="numeric"
          value={values.year} error={errors.year}
          onChange={(e) => set("year", e.target.value)} />
        <Field id="veh-plaque" label={t("fleet.plate")}
          value={values.plate_number} error={errors.plate_number}
          placeholder={t("fleet.platePlaceholder")}
          hint={t("fleet.plateHint")}
          onChange={(e) => set("plate_number", e.target.value)} />
        <SelectField id="veh-agence" label={t("fleet.branch")}
          value={values.branch_id}
          onChange={(e) => set("branch_id", e.target.value)}>
          <option value="">{t("fleet.noBranch")}</option>
          {fleet.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name} — {branch.city}
            </option>
          ))}
        </SelectField>
        <SelectField id="veh-categorie" label={t("catalogue.category")}
          value={values.category_id}
          onChange={(e) => set("category_id", e.target.value)}>
          <option value="">{t("fleet.noCategory")}</option>
          {fleet.categories.map((category) => (
            <option key={category.id} value={category.id}>
              {categoryLabel(lang, category.name)}
            </option>
          ))}
        </SelectField>
        <SelectField id="veh-boite" label={t("catalogue.gearbox")}
          value={values.transmission}
          onChange={(e) => set("transmission", e.target.value)}>
          <option value="manual">{t("transmission.manual")}</option>
          <option value="automatic">{t("transmission.automatic")}</option>
        </SelectField>
        <SelectField id="veh-carburant" label={t("catalogue.fuel")}
          value={values.fuel}
          onChange={(e) => set("fuel", e.target.value)}>
          <option value="petrol">{t("fuel.petrol")}</option>
          <option value="diesel">{t("fuel.diesel")}</option>
          <option value="hybrid">{t("fuel.hybrid")}</option>
          <option value="electric">{t("fuel.electric")}</option>
        </SelectField>
        <Field id="veh-places" label={t("fleet.seats")} type="number" inputMode="numeric"
          min={2} max={12} value={values.seats} error={errors.seats}
          onChange={(e) => set("seats", e.target.value)} />
        <Field id="veh-km" label={t("fleet.mileage")} type="number"
          inputMode="numeric" min={0} value={values.mileage_km}
          error={errors.mileage_km}
          onChange={(e) => set("mileage_km", e.target.value)} />
        <Field id="veh-prix" label={t("fleet.pricePerDay")} type="number"
          inputMode="decimal" min={0} step="0.01" value={values.daily_price}
          error={errors.daily_price} placeholder={t("fleet.pricePlaceholder")}
          onChange={(e) => set("daily_price", e.target.value)} />
        <Field id="veh-caution" label={t("fleet.depositMad")} type="number"
          inputMode="decimal" min={0} step="0.01" value={values.deposit}
          error={errors.deposit}
          onChange={(e) => set("deposit", e.target.value)} />
        <div className="sm:col-span-2 lg:col-span-3">
          <Field id="veh-photo" label={t("fleet.photoUrl")}
            type="url" value={values.photo_url} error={errors.photo_url}
            placeholder="https://…"
            hint={t("fleet.photoHint")}
            onChange={(e) => set("photo_url", e.target.value)} />
        </div>
        <Field id="veh-assurance" label={t("fleet.insuranceUntil")}
          type="date" value={values.insurance_expires_at}
          error={errors.insurance_expires_at}
          onChange={(e) => set("insurance_expires_at", e.target.value)} />
        <Field id="veh-controle" label={t("fleet.technicalUntil")}
          type="date" value={values.technical_inspection_expires_at}
          error={errors.technical_inspection_expires_at}
          onChange={(e) =>
            set("technical_inspection_expires_at", e.target.value)} />
        <SelectField id="veh-statut" label={t("fleet.vehicleState")}
          value={values.status}
          onChange={(e) => set("status", e.target.value)}>
          <option value="active">{t("fleet.stateActive")}</option>
          <option value="maintenance">{t("fleet.stateMaintenance")}</option>
          <option value="out_of_service">{t("fleet.stateOut")}</option>
        </SelectField>
      </div>

      <label className="mt-5 flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={values.published}
          onChange={(e) => set("published", e.target.checked)}
          className="mt-1 h-5 w-5 accent-blue"
        />
        <span>
          <span className="font-semibold text-ink">{t("fleet.publish")}</span>
          <span className="block text-sm leading-relaxed text-muted">
            {t("fleet.publishHint")}
          </span>
        </span>
      </label>

      <div className="mt-5 flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy
            ? t("fleet.saving")
            : editing
              ? t("fleet.saveChanges")
              : t("fleet.addVehicle")}
        </button>
        <button type="button" onClick={onCancel} className={btnQuiet}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------
// Documents + maintenance panel for one vehicle
// ---------------------------------------------------------------------

function VehiclePanel({
  vehicle,
  onChanged,
}: {
  vehicle: AgencyVehicle;
  onChanged: () => Promise<void>;
}) {
  const { lang, t } = useLanguage();
  const [insurance, setInsurance] = useState(
    vehicle.documents.insurance.expires_at ?? "",
  );
  const [technical, setTechnical] = useState(
    vehicle.documents.technical_inspection.expires_at ?? "",
  );
  const [maintenance, setMaintenance] = useState<MaintenanceFormValues>({
    starts_at: "",
    ends_at: "",
    reason: "",
    cost: "",
  });
  const [maintenanceErrors, setMaintenanceErrors] = useState<
    Partial<Record<keyof MaintenanceFormValues, string>>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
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

  return (
    <div className="border-t border-line bg-mist/50 px-4 py-5 sm:px-5">
      {error && (
        <div className="mb-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      <VehicleGalleryManager vehicle={vehicle} onChanged={onChanged} />

      <h4 className="mt-8 font-display text-lg font-extrabold tracking-tight text-heading">
        {t("fleet.documents")}
      </h4>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {t("fleet.documentsNote")}
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field id={`doc-assurance-${vehicle.id}`}
          label={t("fleet.insuranceUntil")} type="date"
          value={insurance} onChange={(e) => setInsurance(e.target.value)} />
        <Field id={`doc-controle-${vehicle.id}`}
          label={t("fleet.technicalUntil")} type="date"
          value={technical} onChange={(e) => setTechnical(e.target.value)} />
      </div>
      <button
        type="button"
        disabled={busy}
        className={`${btnSmallPrimary} mt-4`}
        onClick={() =>
          void run(() =>
            updateVehicleDocuments(vehicle.id, insurance, technical),
          )
        }
      >
        {t("fleet.saveDates")}
      </button>

      <MaintenanceHistory vehicle={vehicle} onChanged={onChanged} />

      <h4 className="mt-8 font-display text-lg font-extrabold tracking-tight text-heading">
        {t("fleet.maintenanceTitle")}
      </h4>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
        {t("fleet.maintenanceBlocksNote")}
      </p>
      {vehicle.maintenance.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{t("fleet.noMaintenance")}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {vehicle.maintenance.map((block) => (
            <li
              key={block.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-2.5 text-sm"
            >
              <span className="font-semibold text-ink">{block.reason}</span>
              <span className="text-muted">
                {formatDateTime(block.starts_at, lang)} →{" "}
                {formatDateTime(block.ends_at, lang)}
              </span>
              {block.cost !== null && (
                <span className="text-muted">{formatMad(block.cost, lang)}</span>
              )}
              {confirmRemoveId === block.id ? (
                <span className="ml-auto flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-danger">
                    {t("fleet.maintenanceRemoveConfirm", {
                      reason: block.reason,
                    })}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    className={btnDanger}
                    onClick={() => {
                      setConfirmRemoveId(null);
                      void run(() =>
                        deleteMaintenance(vehicle.id, block.id),
                      );
                    }}
                  >
                    {t("fleet.removeYes")}
                  </button>
                  <button
                    type="button"
                    className={btnQuiet}
                    onClick={() => setConfirmRemoveId(null)}
                  >
                    {t("fleet.keep")}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  className={`${btnQuiet} ml-auto text-sm`}
                  onClick={() => setConfirmRemoveId(block.id)}
                >
                  {t("fleet.remove")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label={t("fleet.maintenanceFormLabel", { brand: vehicle.brand, model: vehicle.model })}
        onSubmit={(event) => {
          event.preventDefault();
          const errors = validateMaintenanceForm(maintenance, lang);
          setMaintenanceErrors(errors);
          if (Object.keys(errors).length > 0) return;
          void run(async () => {
            await createMaintenance(vehicle.id, {
              startsAt: maintenance.starts_at,
              endsAt: maintenance.ends_at,
              reason: maintenance.reason,
              cost: maintenance.cost,
            });
            setMaintenance({ starts_at: "", ends_at: "", reason: "", cost: "" });
          });
        }}
      >
        <Field id={`ent-debut-${vehicle.id}`} label={t("fleet.start")} type="datetime-local"
          value={maintenance.starts_at} error={maintenanceErrors.starts_at}
          onChange={(e) =>
            setMaintenance({ ...maintenance, starts_at: e.target.value })} />
        <Field id={`ent-fin-${vehicle.id}`} label={t("fleet.end")} type="datetime-local"
          value={maintenance.ends_at} error={maintenanceErrors.ends_at}
          onChange={(e) =>
            setMaintenance({ ...maintenance, ends_at: e.target.value })} />
        <Field id={`ent-motif-${vehicle.id}`} label={t("fleet.reason")}
          value={maintenance.reason} error={maintenanceErrors.reason}
          placeholder={t("fleet.reasonPlaceholder")}
          onChange={(e) =>
            setMaintenance({ ...maintenance, reason: e.target.value })} />
        <Field id={`ent-cout-${vehicle.id}`} label={t("fleet.costOptional")}
          type="number" inputMode="decimal" min={0} step="0.01"
          value={maintenance.cost} error={maintenanceErrors.cost}
          onChange={(e) =>
            setMaintenance({ ...maintenance, cost: e.target.value })} />
        <div className="sm:col-span-2 lg:col-span-4">
          <button type="submit" disabled={busy} className={btnSecondary}>
            {t("fleet.blockPeriod")}
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------
// One fleet row
// ---------------------------------------------------------------------

function DocumentBadge({
  type,
  expiresAt,
}: {
  type: "insurance" | "technical_inspection";
  expiresAt: string | null;
}) {
  const { lang } = useLanguage();
  const { status } = expiryInfo(expiresAt);
  const tone =
    status === "expired" || status === "missing"
      ? "border-danger/50 bg-danger-bg text-danger"
      : status === "expiring"
        ? "border-amber bg-warning-bg text-ink"
        : "border-line bg-success-bg text-heading";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      {documentBadgeLabel(type, expiresAt, new Date(), lang)}
    </span>
  );
}

function FleetRow({
  vehicle,
  expanded,
  onTogglePanel,
  onEdit,
  onChanged,
}: {
  vehicle: AgencyVehicle;
  expanded: boolean;
  onTogglePanel: () => void;
  onEdit: () => void;
  onChanged: () => Promise<void>;
}) {
  const { lang, t } = useLanguage();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : t("client.actionError"),
      );
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  const nextMaintenance = vehicle.maintenance[0];

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="flex flex-wrap gap-5 p-5">
        <div className="w-40 shrink-0 overflow-hidden rounded-xl bg-mist sm:w-48">
          <VehiclePhoto vehicle={vehicle} />
        </div>
        <div className="min-w-64 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="font-display text-2xl font-extrabold tracking-tight text-heading">
              {vehicle.brand} {vehicle.model}
              <span className="ml-2 text-base font-medium text-muted">
                {vehicle.year}
              </span>
            </h3>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${
                vehicle.published
                  ? "border-line-dark bg-navy text-amber"
                  : "border-amber bg-warning-bg text-ink"
              }`}
            >
              {vehicle.published ? t("fleet.published") : t("fleet.unpublished")}
            </span>
            {vehicle.status !== "active" && (
              <span className="inline-flex items-center rounded-full border border-danger/50 bg-danger-bg px-2.5 py-1 text-xs font-semibold text-danger">
                {vehicleStatusLabel(vehicle.status, lang)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">
            {t("fleet.plateLabel", { plate: vehicle.plate_number })}
            {vehicle.category_name
              ? ` · ${categoryLabel(lang, vehicle.category_name)}`
              : ""}
            {vehicle.branch_name
              ? ` · ${vehicle.branch_name} (${vehicle.branch_city})`
              : ` · ${t("fleet.noBranchShort")}`}
          </p>
          <p className="mt-1.5 text-sm text-ink">
            {transmissionLabel(vehicle.transmission, lang)} ·{" "}
            {fuelLabel(vehicle.fuel, lang)} ·{" "}
            {t("common.seats", { count: vehicle.seats })} ·{" "}
            {formatMileage(vehicle.mileage_km, lang)}
          </p>
          <p className="mt-1.5 text-sm text-muted">
            <strong className="font-display text-lg font-extrabold text-heading">
              {formatMad(vehicle.daily_price, lang)}
            </strong>{" "}
            {t("fleet.priceLine", {
              deposit: formatMad(vehicle.deposit, lang),
              total: t(
                vehicle.reservation_counts.total > 1
                  ? "fleet.reservationsCountPlural"
                  : "fleet.reservationsCount",
                { count: vehicle.reservation_counts.total },
              ),
              active: t(
                vehicle.reservation_counts.active > 1
                  ? "fleet.activeCountPlural"
                  : "fleet.activeCount",
                { count: vehicle.reservation_counts.active },
              ),
            })}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <DocumentBadge
              type="insurance"
              expiresAt={vehicle.documents.insurance.expires_at}
            />
            <DocumentBadge
              type="technical_inspection"
              expiresAt={vehicle.documents.technical_inspection.expires_at}
            />
            {nextMaintenance && (
              <span className="inline-flex items-center rounded-full border border-amber bg-warning-bg px-2.5 py-1 text-xs font-semibold text-ink">
                {t("fleet.maintenanceFrom", {
                  reason: nextMaintenance.reason,
                  date: formatDateTime(nextMaintenance.starts_at, lang),
                })}
              </span>
            )}
          </div>
          {error && (
            <div className="mt-3">
              <Alert kind="error">{error}</Alert>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" onClick={onEdit} className={btnSmallPrimary}>
              {t("fleet.edit")}
            </button>
            <button
              type="button"
              disabled={busy}
              className={btnSecondary}
              onClick={() =>
                void run(() =>
                  setVehiclePublished(vehicle.id, !vehicle.published),
                )
              }
            >
              {vehicle.published ? t("fleet.unpublish") : t("fleet.publishAction")}
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={onTogglePanel}
              className={btnQuiet}
            >
              {expanded
                ? t("fleet.hidePanel")
                : t("fleet.showPanel")}
            </button>
            {confirmDelete ? (
              <>
                <span className="text-sm font-medium text-danger">
                  {t("fleet.deleteConfirm", {
                    brand: vehicle.brand,
                    model: vehicle.model,
                    plate: vehicle.plate_number,
                  })}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  className={btnDanger}
                  onClick={() => void run(() => deleteVehicle(vehicle.id))}
                >
                  {t("fleet.deleteYes")}
                </button>
                <button
                  type="button"
                  className={btnQuiet}
                  onClick={() => setConfirmDelete(false)}
                >
                  {t("fleet.keep")}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`${btnQuiet} text-danger`}
                onClick={() => setConfirmDelete(true)}
              >
                {t("fleet.delete")}
              </button>
            )}
          </div>
        </div>
      </div>
      {expanded && <VehiclePanel vehicle={vehicle} onChanged={onChanged} />}
    </article>
  );
}

// ---------------------------------------------------------------------
// Fleet section
// ---------------------------------------------------------------------

export function FleetManager({
  fleet,
  fleetError,
  onChanged,
}: {
  fleet: FleetResult | null;
  fleetError: string | null;
  onChanged: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const [formState, setFormState] = useState<
    | { mode: "closed" }
    | { mode: "create" }
    | { mode: "edit"; vehicle: AgencyVehicle }
  >({ mode: "closed" });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section aria-labelledby="ma-flotte" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="ma-flotte"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("dash.fleet")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            {t("fleet.subtitle")}
          </p>
        </div>
        {formState.mode === "closed" && fleet && (
          <button
            type="button"
            className={btnPrimary}
            onClick={() => setFormState({ mode: "create" })}
          >
            {t("fleet.addVehicle")}
          </button>
        )}
      </div>

      {fleetError ? (
        <div className="mt-5">
          <Alert kind="error">{fleetError}</Alert>
        </div>
      ) : fleet === null ? (
        <div className="mt-5">
          <Spinner label={t("fleet.loading")} />
        </div>
      ) : (
        <>
          {formState.mode === "create" && (
            <VehicleForm
              fleet={fleet}
              editing={false}
              initial={emptyForm(fleet.branches[0]?.id ?? "")}
              onCancel={() => setFormState({ mode: "closed" })}
              onSaved={async (values) => {
                await createVehicle(values);
                setFormState({ mode: "closed" });
                await onChanged();
              }}
            />
          )}
          {formState.mode === "edit" && (
            <VehicleForm
              key={formState.vehicle.id}
              fleet={fleet}
              editing
              initial={formFromVehicle(formState.vehicle)}
              onCancel={() => setFormState({ mode: "closed" })}
              onSaved={async (values) => {
                const keepPhoto =
                  !/^https?:\/\//.test(formState.vehicle.photo_url ?? "") &&
                  values.photo_url.trim() === "";
                await updateVehicle(formState.vehicle.id, values, keepPhoto);
                setFormState({ mode: "closed" });
                await onChanged();
              }}
            />
          )}

          {fleet.vehicles.length === 0 ? (
            <p className="mt-5 leading-relaxed text-muted">{t("fleet.empty")}</p>
          ) : (
            <div className="mt-5 space-y-4">
              {fleet.vehicles.map((vehicle) => (
                <FleetRow
                  key={vehicle.id}
                  vehicle={vehicle}
                  expanded={expandedId === vehicle.id}
                  onTogglePanel={() =>
                    setExpandedId(
                      expandedId === vehicle.id ? null : vehicle.id,
                    )
                  }
                  onEdit={() => setFormState({ mode: "edit", vehicle })}
                  onChanged={onChanged}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
