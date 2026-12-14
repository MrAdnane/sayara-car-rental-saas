import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { apiFetch } from "../lib/api";
import { Alert, Eyebrow, SelectField, Spinner, StatCard, StatusBadge } from "../components/ui";
import { AgencyAlerts, FleetManager } from "../components/FleetManager";
import { fetchAgencyAlerts, fetchFleet, type FleetResult } from "../lib/fleetApi";
import { ReservationCard } from "../components/ReservationCard";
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

export function AgencyHome() {
  const { profile, membership } = useAuth();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [statutFilter, setStatutFilter] = useState<ReservationStatus | "">("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fleet, setFleet] = useState<FleetResult | null>(null);
  const [fleetError, setFleetError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AgencyAlert[] | null>(null);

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
      setError("Impossible de charger les chiffres de votre agence.");
    }
  }, [agencyId]);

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
          : "Impossible de charger les réservations reçues.",
      );
    }
  }, [agencyId, statutFilter]);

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
          : "Impossible de charger votre flotte.",
      );
      setAlerts([]);
    }
  }, [agencyId]);

  useEffect(() => {
    void loadFleet();
  }, [loadFleet]);

  const handleFleetChanged = useCallback(async () => {
    await Promise.all([loadFleet(), loadCounts()]);
  }, [loadFleet, loadCounts]);

  async function handleAction(
    reservation: Reservation,
    status: ReservationStatus,
  ) {
    setBusyId(reservation.id);
    setInboxError(null);
    try {
      await changeReservationStatus(reservation.id, status);
      await Promise.all([loadInbox(), loadCounts()]);
    } catch (actionError) {
      setInboxError(
        actionError instanceof Error
          ? actionError.message
          : "L'action n'a pas pu être effectuée.",
      );
      void loadInbox();
    } finally {
      setBusyId(null);
    }
  }

  if (!profile) return null;

  if (!agency) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-12 sm:px-8">
        <Eyebrow>Espace agence</Eyebrow>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-green-deep">Espace agence</h1>
        <Alert kind="info">
          Votre compte a un rôle d'agence, mais aucune agence ne lui est
          rattachée pour le moment. Si vous venez d'être approuvé,
          reconnectez-vous ; sinon contactez l'administration.
        </Alert>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10 px-5 py-10 sm:px-8">
      <div className="flex flex-wrap items-start gap-4 border-b border-line pb-6">
        <div className="min-w-0 flex-1">
          <Eyebrow>Espace agence</Eyebrow>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-green-deep">{agency.name}</h1>
          <p className="mt-2 text-muted">
            {agency.city} — vous êtes{" "}
            {membership?.role === "owner" ? "propriétaire" : "agent"} de
            cette agence.
          </p>
        </div>
        <StatusBadge status={agency.status} />
      </div>

      {agency.status === "pending" && (
        <Alert kind="info">
          Votre agence est en attente de validation par l'administration.
          Elle n'apparaît pas encore dans le catalogue public.
        </Alert>
      )}
      {agency.status === "suspended" && (
        <Alert kind="error">
          Votre agence est suspendue : elle n'apparaît plus dans le
          catalogue public. Contactez l'administration de la plateforme.
        </Alert>
      )}

      <AgencyAlerts alerts={alerts} />

      {error && <Alert kind="error">{error}</Alert>}
      {!counts && !error && <Spinner label="Chargement de vos chiffres…" />}
      {counts && (
        <div className="grid gap-8 sm:grid-cols-3">
          <StatCard label="Véhicules de l'agence" value={counts.vehicles} />
          <StatCard label="Réservations reçues" value={counts.reservations} />
          <StatCard
            label="Demandes en attente"
            value={counts.pendingReservations}
          />
        </div>
      )}

      <FleetManager
        fleet={fleet}
        fleetError={fleetError}
        onChanged={handleFleetChanged}
      />

      <section aria-labelledby="reservations-recues">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              id="reservations-recues"
              className="font-display text-2xl font-semibold tracking-tight text-green-deep"
            >
              Réservations reçues
            </h2>
            <p className="mt-1 text-sm text-muted">
              Demandes en attente d'abord. Aucun e-mail n'est envoyé pour
              le moment : le client suit le statut dans son espace.
            </p>
          </div>
          <div className="w-full sm:w-64">
            <SelectField
              id="filtre-statut"
              label="Filtrer par statut"
              value={statutFilter}
              onChange={(e) =>
                setStatutFilter(e.target.value as ReservationStatus | "")
              }
            >
              <option value="">Tous les statuts</option>
              <option value="pending">En attente</option>
              <option value="confirmed">Confirmées</option>
              <option value="in_progress">En cours</option>
              <option value="completed">Terminées</option>
              <option value="rejected">Refusées</option>
              <option value="cancelled_client">Annulées par le client</option>
              <option value="cancelled_agency">Annulées par l'agence</option>
              <option value="expired">Expirées</option>
            </SelectField>
          </div>
        </div>

        {inboxError ? (
          <div className="mt-5">
            <Alert kind="error">{inboxError}</Alert>
          </div>
        ) : reservations === null ? (
          <div className="mt-5">
            <Spinner label="Chargement des réservations…" />
          </div>
        ) : reservations.length === 0 ? (
          <p className="mt-4 leading-relaxed text-muted">
            Aucune réservation dans cette vue pour le moment.
          </p>
        ) : (
          <div className="mt-2">
            {reservations.map((reservation) => (
              <ReservationCard
                key={reservation.id}
                reservation={reservation}
                actor="agency"
                busy={busyId === reservation.id}
                onAction={handleAction}
              />
            ))}
            <div className="border-t border-line" />
          </div>
        )}
      </section>

    </div>
  );
}
