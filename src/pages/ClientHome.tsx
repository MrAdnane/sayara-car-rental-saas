import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { DashboardShell } from "../components/DashboardShell";
import { ReservationCard } from "../components/ReservationCard";
import { NotificationPanel } from "../components/NotificationPanel";
import { ProfileForm } from "../components/ProfileForm";
import { Alert, PageHeader, Spinner, btnPrimary } from "../components/ui";
import { useLanguage } from "../i18n/LanguageContext";
import {
  changeReservationStatus,
  fetchMyReservations,
} from "../lib/reservationsApi";
import { roleLabel } from "../lib/roles";
import type { Reservation, ReservationStatus } from "../lib/types";

export function ClientHome() {
  const { profile } = useAuth();
  const { lang, t } = useLanguage();
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notificationsKey, setNotificationsKey] = useState(0);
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
          : t("client.loadError"),
      );
    }
    // t changes with the language; reloading on language switch is
    // harmless and keeps any error message in the right language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isClient, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!profile) return null;

  async function handleAction(
    reservation: Reservation,
    status: ReservationStatus,
  ) {
    setBusyId(reservation.id);
    setError(null);
    try {
      const updated = await changeReservationStatus(reservation.id, status);
      setNotificationsKey((key) => key + 1);
      setReservations((current) =>
        (current ?? []).map((item) =>
          item.id === updated.id ? updated : item,
        ),
      );
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : t("client.actionError"),
      );
      void load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      spaceLabel={t("dash.clientSpace")}
      sections={[
        { id: "vue-ensemble", label: t("dash.overview") },
        // Only clients get the panel here; other roles have their
        // notifications in their own space (no dead anchor).
        ...(isClient
          ? [{ id: "notifications", label: t("dash.notifications") }]
          : []),
        { id: "mes-reservations", label: t("dash.myReservations") },
        { id: "mon-profil", label: t("dash.profile") },
      ]}
    >
      <div className="mx-auto w-full max-w-6xl space-y-12 px-5 py-10 sm:px-8">
        <div id="vue-ensemble" className="scroll-mt-24">
          <PageHeader
            title={
              profile.full_name
                ? t("client.helloName", { name: profile.full_name })
                : t("client.hello")
            }
          >
            <p>
              {t("client.subtitle", {
                role: roleLabel(profile.role, lang).toLowerCase(),
              })}
            </p>
          </PageHeader>
        </div>

        {isClient && <NotificationPanel refreshKey={notificationsKey} />}

        <section aria-labelledby="mes-reservations" className="scroll-mt-24">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2
              id="mes-reservations"
              className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
            >
              {t("dash.myReservations")}
            </h2>
            <Link to="/vehicules" className={btnPrimary}>
              {t("client.bookVehicle")}
            </Link>
          </div>

          {!isClient ? (
            <p className="mt-4 leading-relaxed text-muted">
              {t("client.notClient", {
                role: roleLabel(profile.role, lang).toLowerCase(),
              })}
            </p>
          ) : error ? (
            <div className="mt-5 space-y-4">
              <Alert kind="error">{error}</Alert>
              <button
                type="button"
                className={btnPrimary}
                onClick={() => void load()}
              >
                {t("common.retry")}
              </button>
            </div>
          ) : reservations === null ? (
            <div className="mt-5">
              <Spinner label={t("client.loadingReservations")} />
            </div>
          ) : reservations.length === 0 ? (
            <p className="mt-4 max-w-2xl leading-relaxed text-muted">
              {t("client.empty")}
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {reservations.map((reservation) => (
                <ReservationCard
                  key={reservation.id}
                  reservation={reservation}
                  actor="client"
                  busy={busyId === reservation.id}
                  onAction={handleAction}
                />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="mon-profil" className="scroll-mt-24">
          <h2
            id="mon-profil"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("dash.profile")}
          </h2>
          <ProfileForm />
        </section>
      </div>
    </DashboardShell>
  );
}
