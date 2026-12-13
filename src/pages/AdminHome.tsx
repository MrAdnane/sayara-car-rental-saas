import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import type { Agency, AgencyStatus, PlatformStats } from "../lib/types";
import { Alert, Eyebrow, Spinner, StatCard, StatusBadge, btnDanger, btnSmallPrimary } from "../components/ui";

/**
 * Super-admin home: aggregated platform totals and agency
 * approval/suspension, via /api/admin/*. The API only returns totals
 * for this role: never client documents or reservation details.
 */
export function AdminHome() {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAgencyId, setBusyAgencyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [statsData, agenciesData] = await Promise.all([
        apiFetch<{ stats: PlatformStats }>("/api/admin/stats"),
        apiFetch<{ agencies: Agency[] }>("/api/admin/agences"),
      ]);
      setStats(statsData.stats);
      setAgencies(agenciesData.agencies);
      setError(null);
    } catch {
      setError("Impossible de charger les données de la plateforme.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeStatus(agency: Agency, status: AgencyStatus) {
    setBusyAgencyId(agency.id);
    setError(null);
    // The API checks the caller is a super admin and, on approval,
    // promotes the agency owner in the same transaction.
    try {
      await apiFetch(`/api/admin/agences/${agency.id}/statut`, {
        method: "PATCH",
        body: { status },
      });
      await load();
    } catch {
      setError(
        `Le changement de statut de « ${agency.name} » a échoué. Réessayez.`,
      );
    } finally {
      setBusyAgencyId(null);
    }
  }

  if (loading)
    return (
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
        <Spinner label="Chargement de la plateforme…" />
      </div>
    );

  const pending = agencies.filter((a) => a.status === "pending");
  const others = agencies.filter((a) => a.status !== "pending");

  return (
    <div className="mx-auto w-full max-w-6xl space-y-12 px-5 py-10 sm:px-8">
      <div className="border-b border-line pb-6">
        <Eyebrow>Administration</Eyebrow>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-green-deep">
          Administration de la plateforme
        </h1>
        <p className="mt-1 text-muted">
          Totaux agrégés uniquement : aucun document client, aucun détail
          de réservation n'est accessible depuis ce rôle.
        </p>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      {stats && (
        <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Agences au total" value={stats.total_agencies} />
          <StatCard label="Agences approuvées" value={stats.approved_agencies} />
          <StatCard label="Demandes en attente" value={stats.pending_agencies} />
          <StatCard label="Véhicules au total" value={stats.total_vehicles} />
          <StatCard label="Réservations au total" value={stats.total_reservations} />
          <StatCard
            label="Locations terminées"
            value={stats.completed_reservations}
          />
          <StatCard
            label="Revenu des locations terminées (MAD)"
            value={Number(stats.completed_revenue).toLocaleString("fr-MA")}
          />
        </div>
      )}

      <section aria-labelledby="demandes-agences">
        <h2 id="demandes-agences" className="font-display text-2xl font-semibold tracking-tight text-green-deep">
          Demandes d'agence en attente ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <p className="mt-3 text-muted">
            Aucune demande en attente pour le moment.
          </p>
        ) : (
          <ul className="mt-5">
            {pending.map((agency) => (
              <li
                key={agency.id}
                className="flex flex-wrap items-center gap-3 border-t border-line py-4 last:border-b"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-semibold text-green-deep">{agency.name}</p>
                  <p className="text-sm text-muted">
                    {agency.city} — demande du{" "}
                    {new Date(agency.created_at).toLocaleDateString("fr-MA")}
                  </p>
                </div>
                <StatusBadge status={agency.status} />
                <button
                  type="button"
                  disabled={busyAgencyId === agency.id}
                  onClick={() => void changeStatus(agency, "approved")}
                  className={btnSmallPrimary}
                >
                  Approuver
                </button>
                <button
                  type="button"
                  disabled={busyAgencyId === agency.id}
                  onClick={() => void changeStatus(agency, "suspended")}
                  className={btnDanger}
                >
                  Refuser / suspendre
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="toutes-agences">
        <h2 id="toutes-agences" className="font-display text-2xl font-semibold tracking-tight text-green-deep">
          Agences approuvées ou suspendues ({others.length})
        </h2>
        {others.length === 0 ? (
          <p className="mt-3 text-muted">Aucune agence pour le moment.</p>
        ) : (
          <ul className="mt-5">
            {others.map((agency) => (
              <li
                key={agency.id}
                className="flex flex-wrap items-center gap-3 border-t border-line py-4 last:border-b"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-semibold text-green-deep">{agency.name}</p>
                  <p className="text-sm text-muted">{agency.city}</p>
                </div>
                <StatusBadge status={agency.status} />
                {agency.status === "approved" ? (
                  <button
                    type="button"
                    disabled={busyAgencyId === agency.id}
                    onClick={() => void changeStatus(agency, "suspended")}
                    className={btnDanger}
                  >
                    Suspendre
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyAgencyId === agency.id}
                    onClick={() => void changeStatus(agency, "approved")}
                    className={btnSmallPrimary}
                  >
                    Réactiver
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
