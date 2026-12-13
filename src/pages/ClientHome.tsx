import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { AgencyRequest } from "../components/AgencyRequest";
import { ReservationCard } from "../components/ReservationCard";
import { Alert, PageHeader, Spinner, btnPrimary } from "../components/ui";
import {
  changeReservationStatus,
  fetchMyReservations,
} from "../lib/reservationsApi";
import { roleLabel } from "../lib/roles";
import type { Reservation, ReservationStatus } from "../lib/types";

export function ClientHome() {
  const { profile } = useAuth();
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const isClient = profile?.role === "client";

  const load = useCallback(async () => {
    if (!isClient) return;
    try {
      setReservations(await fetchMyReservations());
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Impossible de charger vos réservations.",
      );
    }
  }, [isClient]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!profile) return null;

  const rows = [
    { label: "Nom", value: profile.full_name || "—" },
    { label: "E-mail", value: profile.email },
    { label: "Téléphone", value: profile.phone || "Non renseigné" },
  ];

  async function handleAction(
    reservation: Reservation,
    status: ReservationStatus,
  ) {
    setBusyId(reservation.id);
    setError(null);
    try {
      const updated = await changeReservationStatus(reservation.id, status);
      setReservations((current) =>
        (current ?? []).map((item) =>
          item.id === updated.id ? updated : item,
        ),
      );
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "L'action n'a pas pu être effectuée.",
      );
      void load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-12 px-5 py-10 sm:px-8">
      <PageHeader
        eyebrow="Espace client"
        title={`Bonjour${profile.full_name ? `, ${profile.full_name}` : ""}`}
      >
        <p>
          Votre dossier {roleLabel(profile.role).toLowerCase()}, valable
          chez toutes les agences partenaires de Sayara.
        </p>
      </PageHeader>

      <section aria-labelledby="mes-reservations">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2
            id="mes-reservations"
            className="font-display text-2xl font-semibold tracking-tight text-green-deep"
          >
            Mes réservations
          </h2>
          <Link to="/vehicules" className={btnPrimary}>
            Réserver un véhicule
          </Link>
        </div>

        {!isClient ? (
          <p className="mt-4 leading-relaxed text-muted">
            Les réservations sont réservées aux comptes clients. Votre
            compte actuel est un compte {roleLabel(profile.role).toLowerCase()}.
          </p>
        ) : error ? (
          <div className="mt-5 space-y-4">
            <Alert kind="error">{error}</Alert>
            <button type="button" className={btnPrimary} onClick={() => void load()}>
              Réessayer
            </button>
          </div>
        ) : reservations === null ? (
          <div className="mt-5">
            <Spinner label="Chargement de vos réservations…" />
          </div>
        ) : reservations.length === 0 ? (
          <p className="mt-4 max-w-2xl leading-relaxed text-muted">
            Aucune demande pour le moment. Choisissez un véhicule dans le
            catalogue, envoyez votre demande, et suivez ici la réponse de
            l'agence — aucun e-mail n'est envoyé pour le moment, le statut
            vit dans cet espace.
          </p>
        ) : (
          <div className="mt-2">
            {reservations.map((reservation) => (
              <ReservationCard
                key={reservation.id}
                reservation={reservation}
                actor="client"
                busy={busyId === reservation.id}
                onAction={handleAction}
              />
            ))}
            <div className="border-t border-line" />
          </div>
        )}
      </section>

      <section aria-labelledby="mon-profil">
        <h2
          id="mon-profil"
          className="font-display text-2xl font-semibold tracking-tight text-green-deep"
        >
          Mon profil
        </h2>
        <dl className="mt-5">
          {rows.map((row) => (
            <div
              key={row.label}
              className="grid gap-1 border-t border-line py-4 last:border-b sm:grid-cols-[12rem_1fr] sm:gap-6"
            >
              <dt className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-muted">
                {row.label}
              </dt>
              <dd className="font-medium text-ink">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <AgencyRequest />
    </div>
  );
}
