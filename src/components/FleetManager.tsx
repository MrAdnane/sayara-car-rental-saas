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
import {
  formatMad,
  fuelLabel,
  transmissionLabel,
} from "../lib/catalogue";
import {
  documentBadgeLabel,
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

// ---------------------------------------------------------------------
// Alerts panel (top of the agency home). Computed by the API from
// document dates, publication state and maintenance blocks.
// ---------------------------------------------------------------------

function alertText(alert: AgencyAlert): string {
  const vehicle = `${alert.vehicle_name} (${alert.plate_number})`;
  switch (alert.type) {
    case "document_expired":
      return `${vehicle} — ${documentTypeLabel(alert.document_type!)} expirée le ${formatDocumentDate(alert.expires_at ?? null)} : le véhicule est masqué du catalogue.`;
    case "document_missing":
      return `${vehicle} — date d'expiration ${documentTypeLabel(alert.document_type!).toLowerCase()} manquante : le véhicule est masqué du catalogue.`;
    case "document_expiring":
      return `${vehicle} — ${documentTypeLabel(alert.document_type!)} expire dans ${alert.days_remaining} jour${(alert.days_remaining ?? 0) > 1 ? "s" : ""} (le ${formatDocumentDate(alert.expires_at ?? null)}).`;
    case "maintenance_upcoming":
      return `${vehicle} — entretien prévu : ${alert.reason ?? ""} (${formatDateTime(alert.starts_at!)} → ${formatDateTime(alert.ends_at!)}).`;
    case "vehicle_unpublished":
      return `${vehicle} — non publié : invisible dans le catalogue public.`;
  }
}

export function AgencyAlerts({ alerts }: { alerts: AgencyAlert[] | null }) {
  return (
    <section aria-labelledby="alertes-flotte" className="border-t-2 border-sand pt-4">
      <h2
        id="alertes-flotte"
        className="font-display text-2xl font-semibold tracking-tight text-green-deep"
      >
        Alertes de la flotte
      </h2>
      {alerts === null ? (
        <div className="mt-3">
          <Spinner label="Chargement des alertes…" />
        </div>
      ) : alerts.length === 0 ? (
        <p className="mt-2 leading-relaxed text-muted">
          Aucune alerte : documents à jour, véhicules publiés, aucun
          entretien proche. Les alertes sont calculées ici, sans envoi
          d'e-mail pour le moment.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {alerts.map((alert, index) => (
            <li
              key={`${alert.vehicle_id}-${alert.type}-${alert.document_type ?? alert.maintenance_id ?? index}`}
              className={`border-l-[3px] px-4 py-2.5 text-sm leading-relaxed ${
                alert.type === "document_expired" ||
                alert.type === "document_missing"
                  ? "border-danger bg-danger-bg text-danger"
                  : "border-sand bg-warning-bg text-ink"
              }`}
            >
              {alertText(alert)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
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
    photo_url: vehicle.photo_url ?? "",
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors = validateVehicleForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setBusy(true);
    setApiError(null);
    try {
      await onSaved(values);
    } catch (error) {
      setApiError(
        error instanceof Error
          ? error.message
          : "L'enregistrement n'a pas pu être effectué.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-5 border border-line bg-surface p-5"
      aria-label={editing ? "Modifier le véhicule" : "Ajouter un véhicule"}
    >
      <h3 className="font-display text-xl font-semibold text-green-deep">
        {editing ? "Modifier le véhicule" : "Ajouter un véhicule"}
      </h3>
      {apiError && (
        <div className="mt-4">
          <Alert kind="error">{apiError}</Alert>
        </div>
      )}
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="veh-marque" label="Marque" value={values.brand}
          error={errors.brand} placeholder="Ex. Dacia"
          onChange={(e) => set("brand", e.target.value)} />
        <Field id="veh-modele" label="Modèle" value={values.model}
          error={errors.model} placeholder="Ex. Logan"
          onChange={(e) => set("model", e.target.value)} />
        <Field id="veh-annee" label="Année" type="number" inputMode="numeric"
          value={values.year} error={errors.year}
          onChange={(e) => set("year", e.target.value)} />
        <Field id="veh-plaque" label="Plaque d'immatriculation"
          value={values.plate_number} error={errors.plate_number}
          placeholder="Ex. 48291-A-6"
          hint="Visible par votre agence uniquement, jamais dans le catalogue public."
          onChange={(e) => set("plate_number", e.target.value)} />
        <SelectField id="veh-agence" label="Agence de rattachement"
          value={values.branch_id}
          onChange={(e) => set("branch_id", e.target.value)}>
          <option value="">Sans agence de rattachement</option>
          {fleet.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name} — {branch.city}
            </option>
          ))}
        </SelectField>
        <SelectField id="veh-categorie" label="Catégorie"
          value={values.category_id}
          onChange={(e) => set("category_id", e.target.value)}>
          <option value="">Sans catégorie</option>
          {fleet.categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </SelectField>
        <SelectField id="veh-boite" label="Boîte de vitesses"
          value={values.transmission}
          onChange={(e) => set("transmission", e.target.value)}>
          <option value="manual">Manuelle</option>
          <option value="automatic">Automatique</option>
        </SelectField>
        <SelectField id="veh-carburant" label="Carburant"
          value={values.fuel}
          onChange={(e) => set("fuel", e.target.value)}>
          <option value="petrol">Essence</option>
          <option value="diesel">Diesel</option>
          <option value="hybrid">Hybride</option>
          <option value="electric">Électrique</option>
        </SelectField>
        <Field id="veh-places" label="Places" type="number" inputMode="numeric"
          min={2} max={12} value={values.seats} error={errors.seats}
          onChange={(e) => set("seats", e.target.value)} />
        <Field id="veh-km" label="Kilométrage (km)" type="number"
          inputMode="numeric" min={0} value={values.mileage_km}
          error={errors.mileage_km}
          onChange={(e) => set("mileage_km", e.target.value)} />
        <Field id="veh-prix" label="Prix par jour (MAD)" type="number"
          inputMode="decimal" min={0} step="0.01" value={values.daily_price}
          error={errors.daily_price} placeholder="Ex. 300"
          onChange={(e) => set("daily_price", e.target.value)} />
        <Field id="veh-caution" label="Caution (MAD)" type="number"
          inputMode="decimal" min={0} step="0.01" value={values.deposit}
          error={errors.deposit}
          onChange={(e) => set("deposit", e.target.value)} />
        <div className="sm:col-span-2 lg:col-span-3">
          <Field id="veh-photo" label="Photo du véhicule (adresse URL)"
            type="url" value={values.photo_url} error={errors.photo_url}
            placeholder="https://…"
            hint="Pas d'envoi de fichier pour le moment : collez l'adresse d'une image déjà en ligne, ou laissez vide pour la silhouette dessinée."
            onChange={(e) => set("photo_url", e.target.value)} />
        </div>
        <Field id="veh-assurance" label="Assurance valable jusqu'au"
          type="date" value={values.insurance_expires_at}
          error={errors.insurance_expires_at}
          onChange={(e) => set("insurance_expires_at", e.target.value)} />
        <Field id="veh-controle" label="Contrôle technique valable jusqu'au"
          type="date" value={values.technical_inspection_expires_at}
          error={errors.technical_inspection_expires_at}
          onChange={(e) =>
            set("technical_inspection_expires_at", e.target.value)} />
        <SelectField id="veh-statut" label="État du véhicule"
          value={values.status}
          onChange={(e) => set("status", e.target.value)}>
          <option value="active">En service</option>
          <option value="maintenance">En entretien</option>
          <option value="out_of_service">Hors service</option>
        </SelectField>
      </div>

      <label className="mt-5 flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={values.published}
          onChange={(e) => set("published", e.target.checked)}
          className="mt-1 h-5 w-5 accent-[#123b2f]"
        />
        <span>
          <span className="font-semibold text-ink">
            Publier dans le catalogue public
          </span>
          <span className="block text-sm leading-relaxed text-muted">
            Un véhicule non publié reste invisible. Même publié, il
            n'apparaît que si l'assurance et le contrôle technique
            couvrent les dates demandées.
          </span>
        </span>
      </label>

      <div className="mt-5 flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy
            ? "Enregistrement…"
            : editing
              ? "Enregistrer les modifications"
              : "Ajouter le véhicule"}
        </button>
        <button type="button" onClick={onCancel} className={btnQuiet}>
          Annuler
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
          : "L'action n'a pas pu être effectuée.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-t border-line bg-paper-deep/40 px-4 py-5 sm:px-5">
      {error && (
        <div className="mb-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      <h4 className="font-display text-lg font-semibold text-green-deep">
        Documents
      </h4>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Dates d'expiration uniquement, pas d'envoi de fichiers. Un
        document expiré ou manquant masque le véhicule du catalogue
        immédiatement.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field id={`doc-assurance-${vehicle.id}`}
          label="Assurance valable jusqu'au" type="date"
          value={insurance} onChange={(e) => setInsurance(e.target.value)} />
        <Field id={`doc-controle-${vehicle.id}`}
          label="Contrôle technique valable jusqu'au" type="date"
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
        Enregistrer les dates
      </button>

      <h4 className="mt-8 font-display text-lg font-semibold text-green-deep">
        Entretiens et blocages
      </h4>
      {vehicle.maintenance.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          Aucun entretien à venir. Bloquez une période (vidange,
          réparation) pour masquer le véhicule du catalogue.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {vehicle.maintenance.map((block) => (
            <li
              key={block.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-2.5 text-sm"
            >
              <span className="font-semibold text-ink">{block.reason}</span>
              <span className="text-muted">
                {formatDateTime(block.starts_at)} →{" "}
                {formatDateTime(block.ends_at)}
              </span>
              {block.cost !== null && (
                <span className="text-muted">{formatMad(block.cost)}</span>
              )}
              <button
                type="button"
                disabled={busy}
                className={`${btnQuiet} ml-auto min-h-10 text-sm`}
                onClick={() =>
                  void run(() => deleteMaintenance(vehicle.id, block.id))
                }
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label={`Bloquer un entretien pour ${vehicle.brand} ${vehicle.model}`}
        onSubmit={(event) => {
          event.preventDefault();
          const errors = validateMaintenanceForm(maintenance);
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
        <Field id={`ent-debut-${vehicle.id}`} label="Début" type="datetime-local"
          value={maintenance.starts_at} error={maintenanceErrors.starts_at}
          onChange={(e) =>
            setMaintenance({ ...maintenance, starts_at: e.target.value })} />
        <Field id={`ent-fin-${vehicle.id}`} label="Fin" type="datetime-local"
          value={maintenance.ends_at} error={maintenanceErrors.ends_at}
          onChange={(e) =>
            setMaintenance({ ...maintenance, ends_at: e.target.value })} />
        <Field id={`ent-motif-${vehicle.id}`} label="Motif"
          value={maintenance.reason} error={maintenanceErrors.reason}
          placeholder="Ex. vidange"
          onChange={(e) =>
            setMaintenance({ ...maintenance, reason: e.target.value })} />
        <Field id={`ent-cout-${vehicle.id}`} label="Coût (MAD, optionnel)"
          type="number" inputMode="decimal" min={0} step="0.01"
          value={maintenance.cost} error={maintenanceErrors.cost}
          onChange={(e) =>
            setMaintenance({ ...maintenance, cost: e.target.value })} />
        <div className="sm:col-span-2 lg:col-span-4">
          <button type="submit" disabled={busy} className={btnSecondary}>
            Bloquer cette période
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
  const { status } = expiryInfo(expiresAt);
  const tone =
    status === "expired" || status === "missing"
      ? "border-danger/50 bg-danger-bg text-danger"
      : status === "expiring"
        ? "border-sand bg-warning-bg text-ink"
        : "border-line bg-success-bg text-green-deep";
  return (
    <span
      className={`inline-flex items-center border px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      {documentBadgeLabel(type, expiresAt)}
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
          : "L'action n'a pas pu être effectuée.",
      );
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  const nextMaintenance = vehicle.maintenance[0];

  return (
    <article className="border-t border-line">
      <div className="flex flex-wrap gap-5 py-5">
        <div className="w-40 shrink-0 bg-paper-deep/70 px-3 pb-1 pt-3 sm:w-48">
          <VehiclePhoto vehicle={vehicle} />
        </div>
        <div className="min-w-64 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="font-display text-2xl font-semibold tracking-tight text-green-deep">
              {vehicle.brand} {vehicle.model}
              <span className="ml-2 text-base font-medium text-muted">
                {vehicle.year}
              </span>
            </h3>
            <span
              className={`inline-flex items-center border px-2.5 py-1 text-xs font-semibold ${
                vehicle.published
                  ? "border-green bg-green text-paper"
                  : "border-sand bg-warning-bg text-ink"
              }`}
            >
              {vehicle.published ? "Publié" : "Non publié"}
            </span>
            {vehicle.status !== "active" && (
              <span className="inline-flex items-center border border-danger/50 bg-danger-bg px-2.5 py-1 text-xs font-semibold text-danger">
                {vehicleStatusLabel(vehicle.status)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">
            Plaque {vehicle.plate_number}
            {vehicle.category_name ? ` · ${vehicle.category_name}` : ""}
            {vehicle.branch_name
              ? ` · ${vehicle.branch_name} (${vehicle.branch_city})`
              : " · sans agence de rattachement"}
          </p>
          <p className="mt-1.5 text-sm text-ink">
            {transmissionLabel(vehicle.transmission)} ·{" "}
            {fuelLabel(vehicle.fuel)} · {vehicle.seats} places ·{" "}
            {formatMileage(vehicle.mileage_km)}
          </p>
          <p className="mt-1.5 text-sm text-muted">
            <strong className="font-display text-lg font-semibold text-green-deep">
              {formatMad(vehicle.daily_price)}
            </strong>{" "}
            / jour · caution {formatMad(vehicle.deposit)} ·{" "}
            {vehicle.reservation_counts.total} réservation
            {vehicle.reservation_counts.total > 1 ? "s" : ""} (
            {vehicle.reservation_counts.active} active
            {vehicle.reservation_counts.active > 1 ? "s" : ""})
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
              <span className="inline-flex items-center border border-sand bg-warning-bg px-2.5 py-1 text-xs font-semibold text-ink">
                Entretien : {nextMaintenance.reason} dès le{" "}
                {formatDateTime(nextMaintenance.starts_at)}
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
              Modifier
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
              {vehicle.published ? "Dépublier" : "Publier"}
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={onTogglePanel}
              className={btnQuiet}
            >
              {expanded
                ? "Masquer documents et entretiens"
                : "Documents et entretiens"}
            </button>
            {confirmDelete ? (
              <>
                <span className="text-sm font-medium text-danger">
                  Supprimer définitivement ce véhicule ?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  className={btnDanger}
                  onClick={() => void run(() => deleteVehicle(vehicle.id))}
                >
                  Oui, supprimer
                </button>
                <button
                  type="button"
                  className={btnQuiet}
                  onClick={() => setConfirmDelete(false)}
                >
                  Garder
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`${btnQuiet} text-danger`}
                onClick={() => setConfirmDelete(true)}
              >
                Supprimer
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
  const [formState, setFormState] = useState<
    | { mode: "closed" }
    | { mode: "create" }
    | { mode: "edit"; vehicle: AgencyVehicle }
  >({ mode: "closed" });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section aria-labelledby="ma-flotte">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="ma-flotte"
            className="font-display text-2xl font-semibold tracking-tight text-green-deep"
          >
            Ma flotte
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Vos véhicules, leurs documents et leurs entretiens. La
            plaque n'est visible que par votre agence ; le catalogue
            public ne la montre jamais.
          </p>
        </div>
        {formState.mode === "closed" && fleet && (
          <button
            type="button"
            className={btnPrimary}
            onClick={() => setFormState({ mode: "create" })}
          >
            Ajouter un véhicule
          </button>
        )}
      </div>

      {fleetError ? (
        <div className="mt-5">
          <Alert kind="error">{fleetError}</Alert>
        </div>
      ) : fleet === null ? (
        <div className="mt-5">
          <Spinner label="Chargement de votre flotte…" />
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
                await updateVehicle(formState.vehicle.id, values);
                setFormState({ mode: "closed" });
                await onChanged();
              }}
            />
          )}

          {fleet.vehicles.length === 0 ? (
            <p className="mt-5 leading-relaxed text-muted">
              Aucun véhicule pour le moment. Ajoutez le premier avec le
              bouton ci-dessus, renseignez ses dates d'assurance et de
              contrôle technique, puis publiez-le pour le voir dans le
              catalogue.
            </p>
          ) : (
            <div className="mt-2">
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
              <div className="border-t border-line" />
            </div>
          )}
        </>
      )}
    </section>
  );
}
