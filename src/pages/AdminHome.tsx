import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import type { Agency, AgencyStatus, PlatformStats } from "../lib/types";
import { Alert, Eyebrow, Spinner, StatCard, StatusBadge, btnDanger, btnSmallPrimary } from "../components/ui";
import { DashboardShell } from "../components/DashboardShell";
import { useLanguage } from "../i18n/LanguageContext";
import { localeFor } from "../lib/i18n";

/**
 * Super-admin home: aggregated platform totals and agency
 * approval/suspension, via /api/admin/*. The API only returns totals
 * for this role: never client documents or reservation details.
 */
export function AdminHome() {
  const { lang, t } = useLanguage();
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
      setError(t("admin.loadError"));
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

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
      setError(t("admin.statusError", { name: agency.name }));
    } finally {
      setBusyAgencyId(null);
    }
  }

  const sections = [
    { id: "vue-ensemble", label: t("dash.overview") },
    { id: "demandes-agences", label: t("dash.requests") },
    { id: "toutes-agences", label: t("dash.agencies") },
  ];

  if (loading)
    return (
      <DashboardShell spaceLabel={t("dash.adminSpace")} sections={sections}>
        <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
          <Spinner label={t("admin.loading")} />
        </div>
      </DashboardShell>
    );

  const pending = agencies.filter((a) => a.status === "pending");
  const others = agencies.filter((a) => a.status !== "pending");

  const agencyRow = (agency: Agency, actions: React.ReactNode) => (
    <li
      key={agency.id}
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm"
    >
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg font-extrabold tracking-tight text-heading">
          {agency.name}
        </p>
        <p className="text-sm text-muted">
          {t("admin.requestedOn", {
            city: agency.city,
            date: new Date(agency.created_at).toLocaleDateString(
              localeFor(lang),
            ),
          })}
        </p>
      </div>
      <StatusBadge status={agency.status} />
      {actions}
    </li>
  );

  return (
    <DashboardShell spaceLabel={t("dash.adminSpace")} sections={sections}>
      <div className="mx-auto w-full max-w-6xl space-y-12 px-5 py-10 sm:px-8">
        <div id="vue-ensemble" className="scroll-mt-24">
          <Eyebrow>{t("dash.adminSpace")}</Eyebrow>
          <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-heading">
            {t("admin.title")}
          </h1>
          <p className="mt-1 text-muted">{t("admin.subtitle")}</p>
        </div>

        {error && <Alert kind="error">{error}</Alert>}

        {stats && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label={t("admin.statAgencies")} value={stats.total_agencies} />
            <StatCard label={t("admin.statApproved")} value={stats.approved_agencies} />
            <StatCard label={t("admin.statPending")} value={stats.pending_agencies} />
            <StatCard label={t("admin.statVehicles")} value={stats.total_vehicles} />
            <StatCard
              label={t("admin.statReservations")}
              value={stats.total_reservations}
            />
            <StatCard
              label={t("admin.statCompleted")}
              value={stats.completed_reservations}
            />
            <StatCard
              label={t("admin.statRevenue")}
              value={Number(stats.completed_revenue).toLocaleString(
                localeFor(lang),
              )}
            />
          </div>
        )}

        <section aria-labelledby="demandes-agences" className="scroll-mt-24">
          <h2
            id="demandes-agences"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("admin.pendingTitle", { count: pending.length })}
          </h2>
          {pending.length === 0 ? (
            <p className="mt-3 text-muted">{t("admin.noPending")}</p>
          ) : (
            <ul className="mt-5 space-y-3">
              {pending.map((agency) =>
                agencyRow(
                  agency,
                  <>
                    <button
                      type="button"
                      disabled={busyAgencyId === agency.id}
                      onClick={() => void changeStatus(agency, "approved")}
                      className={btnSmallPrimary}
                    >
                      {t("admin.approve")}
                    </button>
                    <button
                      type="button"
                      disabled={busyAgencyId === agency.id}
                      onClick={() => void changeStatus(agency, "suspended")}
                      className={btnDanger}
                    >
                      {t("admin.refuseSuspend")}
                    </button>
                  </>,
                ),
              )}
            </ul>
          )}
        </section>

        <section aria-labelledby="toutes-agences" className="scroll-mt-24">
          <h2
            id="toutes-agences"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("admin.othersTitle", { count: others.length })}
          </h2>
          {others.length === 0 ? (
            <p className="mt-3 text-muted">{t("admin.noAgencies")}</p>
          ) : (
            <ul className="mt-5 space-y-3">
              {others.map((agency) =>
                agencyRow(
                  agency,
                  agency.status === "approved" ? (
                    <button
                      type="button"
                      disabled={busyAgencyId === agency.id}
                      onClick={() => void changeStatus(agency, "suspended")}
                      className={btnDanger}
                    >
                      {t("admin.suspend")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAgencyId === agency.id}
                      onClick={() => void changeStatus(agency, "approved")}
                      className={btnSmallPrimary}
                    >
                      {t("admin.reactivate")}
                    </button>
                  ),
                ),
              )}
            </ul>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
