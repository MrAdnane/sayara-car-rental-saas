import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { apiFetch } from "../lib/api";
import { Alert, Eyebrow, SelectField, Spinner, StatCard, StatusBadge } from "../components/ui";
import { DashboardShell } from "../components/DashboardShell";
import { AgencyAlerts, FleetManager } from "../components/FleetManager";
import { AgencySettings } from "../components/AgencySettings";
import { BranchManager } from "../components/BranchManager";
import { TeamManager } from "../components/TeamManager";
import { CategoryManager } from "../components/CategoryManager";
import { AgencyProfile } from "../components/AgencyProfile";
import type { InspectionInput } from "../lib/rental";
import { AgencyPlanning } from "../components/AgencyPlanning";
import { AgencyReports } from "../components/AgencyReports";
import { NotificationPanel } from "../components/NotificationPanel";
import { AgencyClients } from "../components/AgencyClients";
import { fetchAgencyAlerts, fetchFleet, type FleetResult } from "../lib/fleetApi";
import { ReservationCard } from "../components/ReservationCard";
import { useLanguage } from "../i18n/LanguageContext";
import { reservationStatusLabel } from "../lib/reservations";
import {
  changeReservationStatus,
  fetchAgencyReservations,
} from "../lib/reservationsApi";
import type { AgencyAlert, Reservation, ReservationStatus } from "../lib/types";

interface Counts {
  vehicles: number;
  reservations: number;
  pendingReservations: number;
}

const FILTER_STATUSES: ReservationStatus[] = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "rejected",
  "cancelled_client",
  "cancelled_agency",
  "expired",
];

export function AgencyHome() {
  const { profile, membership } = useAuth();
  const { lang, t } = useLanguage();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [statutFilter, setStatutFilter] = useState<ReservationStatus | "">("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fleet, setFleet] = useState<FleetResult | null>(null);
  const [fleetError, setFleetError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AgencyAlert[] | null>(null);
  // Bumped after an action so notifications/planning/reports
  // recompute instead of showing the pre-action state.
  const [operationsKey, setOperationsKey] = useState(0);

  const agency = membership?.agency ?? null;
  const agencyId = agency?.id;

  // Real counts from GET /api/agences/moi. The API scopes them to
  // the signed-in member's agency; zero is a real answer.
  const loadCounts = useCallback(async () => {
    if (!agencyId) return;
    try {
      const data = await apiFetch<{ counts: Counts }>("/api/agences/moi");
      setCounts(data.counts);
    } catch {
      setError(t("agency.countsError"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agencyId, lang]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts]);

  const loadInbox = useCallback(async () => {
    if (!agencyId) return;
    try {
      setReservations(await fetchAgencyReservations(statutFilter));
      setInboxError(null);
    } catch (loadError) {
      setInboxError(
        loadError instanceof Error
          ? loadError.message
          : t("agency.inboxError"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agencyId, statutFilter, lang]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  // Fleet + alerts (Phase 5). The API scopes both to my agency.
  const loadFleet = useCallback(async () => {
    if (!agencyId) return;
    try {
      const [fleetData, alertData] = await Promise.all([
        fetchFleet(),
        fetchAgencyAlerts(),
      ]);
      setFleet(fleetData);
      setAlerts(alertData);
      setFleetError(null);
    } catch (loadError) {
      setFleetError(
        loadError instanceof Error
          ? loadError.message
          : t("agency.fleetError"),
      );
      setAlerts([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agencyId, lang]);

  useEffect(() => {
    void loadFleet();
  }, [loadFleet]);

  const handleFleetChanged = useCallback(async () => {
    setOperationsKey((key) => key + 1);
    await Promise.all([loadFleet(), loadCounts()]);
  }, [loadFleet, loadCounts]);

  async function handleAction(
    reservation: Reservation,
    status: ReservationStatus,
    inspection?: InspectionInput,
  ) {
    setBusyId(reservation.id);
    setInboxError(null);
    try {
      await changeReservationStatus(reservation.id, status, inspection);
      setOperationsKey((key) => key + 1);
      await Promise.all([loadInbox(), loadCounts()]);
    } catch (actionError) {
      setInboxError(
        actionError instanceof Error
          ? actionError.message
          : t("client.actionError"),
      );
      void loadInbox();
    } finally {
      setBusyId(null);
    }
  }

  // Payment recorded / inspection corrected on a card: reload the
  // inbox (balances), counts, operations and fleet (return mileage).
  const handleReservationChanged = useCallback(async () => {
    setOperationsKey((key) => key + 1);
    await Promise.all([loadInbox(), loadCounts(), loadFleet()]);
  }, [loadInbox, loadCounts, loadFleet]);

  if (!profile) return null;

  // Permission matrix (Phase 9): the owner changes the agency
  // itself; agents operate day-to-day and read the rest.
  const isOwner = membership?.role === "owner";

  // Sidebar groups (Phase 10): pilotage first (what needs attention
  // today), then the day-to-day activity, then agency administration.
  const pilotage = t("dash.groupPilotage");
  const activite = t("dash.groupActivity");
  const agence = t("dash.groupAgency");
  const sections = [
    { id: "vue-ensemble", label: t("dash.overview"), group: pilotage },
    { id: "notifications", label: t("dash.notifications"), group: pilotage },
    { id: "alertes-flotte", label: t("dash.alerts"), group: pilotage },
    { id: "planning", label: t("dash.planning"), group: pilotage },
    { id: "rapports", label: t("dash.reports"), group: pilotage },
    { id: "ma-flotte", label: t("dash.fleet"), group: activite },
    { id: "mes-categories", label: t("dash.categories"), group: activite },
    { id: "reservations-recues", label: t("dash.reservations"), group: activite },
    { id: "mes-clients", label: t("dash.clients"), group: activite },
    { id: "mes-succursales", label: t("dash.branches"), group: agence },
    // Team is owner-only: agents do not see a dead section.
    ...(isOwner ? [{ id: "mon-equipe", label: t("dash.team"), group: agence }] : []),
    { id: "parametres-agence", label: t("dash.settings"), group: agence },
    { id: "profil-agence", label: t("dash.agencyProfile"), group: agence },
  ];

  if (!agency) {
    return (
      <DashboardShell spaceLabel={t("dash.agencySpace")} sections={[]}>
        <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-12 sm:px-8">
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-heading">
            {t("dash.agencySpace")}
          </h1>
          <Alert kind="info">{t("agency.noAgencyText")}</Alert>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell spaceLabel={t("dash.agencySpace")} sections={sections}>
      <div className="mx-auto w-full max-w-6xl space-y-10 px-5 py-10 sm:px-8">
        <div
          id="vue-ensemble"
          className="flex scroll-mt-24 flex-wrap items-start gap-4"
        >
          <div className="min-w-0 flex-1">
            <Eyebrow>{t("dash.agencySpace")}</Eyebrow>
            <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-heading">
              {agency.name}
            </h1>
            <p className="mt-2 text-muted">
              {t("agency.youAre", {
                city: agency.city,
                role:
                  membership?.role === "owner"
                    ? t("agency.ownerRole")
                    : t("agency.agentRole"),
              })}
            </p>
          </div>
          <StatusBadge status={agency.status} />
        </div>

        {agency.status === "pending" && (
          <Alert kind="info">{t("agency.pendingNote")}</Alert>
        )}
        {agency.status === "suspended" && (
          <Alert kind="error">{t("agency.suspendedNote")}</Alert>
        )}

        <NotificationPanel refreshKey={operationsKey} />

        <AgencyAlerts alerts={alerts} />

        {error && <Alert kind="error">{error}</Alert>}
        {!counts && !error && <Spinner label={t("agency.loadingCounts")} />}
        {counts && (
          <div className="grid gap-5 sm:grid-cols-3">
            <StatCard label={t("agency.statVehicles")} value={counts.vehicles} />
            <StatCard
              label={t("agency.statReservations")}
              value={counts.reservations}
            />
            <StatCard
              label={t("agency.statPending")}
              value={counts.pendingReservations}
            />
          </div>
        )}

        <AgencyPlanning refreshKey={operationsKey} />

        <AgencyReports refreshKey={operationsKey} />

        <FleetManager
          fleet={fleet}
          fleetError={fleetError}
          onChanged={handleFleetChanged}
        />

        <CategoryManager
          readOnly={!isOwner}
          onChanged={handleFleetChanged}
        />

        <section aria-labelledby="reservations-recues" className="scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                id="reservations-recues"
                className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
              >
                {t("agency.inboxTitle")}
              </h2>
              <p className="mt-1 text-sm text-muted">{t("agency.inboxNote")}</p>
            </div>
            <div className="w-full sm:w-64">
              <SelectField
                id="filtre-statut"
                label={t("agency.filterStatus")}
                value={statutFilter}
                onChange={(e) =>
                  setStatutFilter(e.target.value as ReservationStatus | "")
                }
              >
                <option value="">{t("agency.allStatuses")}</option>
                {FILTER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {reservationStatusLabel(status, lang)}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>

          {inboxError ? (
            <div className="mt-5">
              <Alert kind="error">{inboxError}</Alert>
            </div>
          ) : reservations === null ? (
            <div className="mt-5">
              <Spinner label={t("agency.loadingReservations")} />
            </div>
          ) : reservations.length === 0 ? (
            <p className="mt-4 leading-relaxed text-muted">
              {t("agency.noReservations")}
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {reservations.map((reservation) => (
                <ReservationCard
                  key={reservation.id}
                  reservation={reservation}
                  actor="agency"
                  busy={busyId === reservation.id}
                  onAction={handleAction}
                  onChanged={handleReservationChanged}
                />
              ))}
            </div>
          )}
        </section>

        <AgencyClients />

        {/* Phase 7. Branch changes reload the fleet so the vehicle
            form's branch select is always current. */}
        <BranchManager onChanged={handleFleetChanged} readOnly={!isOwner} />
        {isOwner && <TeamManager />}
        <AgencySettings readOnly={!isOwner} />
        <AgencyProfile readOnly={!isOwner} />
      </div>
    </DashboardShell>
  );
}
