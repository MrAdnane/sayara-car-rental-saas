import { useCallback, useEffect, useState } from "react";
import { Alert, Spinner } from "./ui";
import { useLanguage } from "../i18n/LanguageContext";
import { localeFor, type Lang } from "../lib/i18n";
import {
  barWidthPercent,
  formatAgeHours,
  formatPercent,
} from "../lib/operations";
import { fetchAgencyReport } from "../lib/operationsApi";
import { reservationStatusLabel } from "../lib/reservations";
import type { AgencyReport, ReservationStatus } from "../lib/types";

const STATUS_ORDER: ReservationStatus[] = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "rejected",
  "cancelled_client",
  "cancelled_agency",
  "expired",
  "no_show",
];

function formatMoney(amount: number, currency: string, lang: Lang): string {
  const formatted = new Intl.NumberFormat(localeFor(lang), {
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} ${currency}`;
}

function ReportCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-line border-t-4 border-t-amber bg-surface p-5 shadow-sm">
      <p className="text-[0.72rem] font-bold uppercase tracking-[0.16em] text-muted">
        {label}
      </p>
      <p className="mt-1 font-display text-3xl font-extrabold tracking-tight text-heading">
        {value}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-muted">{detail}</p>
    </div>
  );
}

/** One horizontal bar row: label, div bar (no chart library), value. */
function BarRow({
  label,
  value,
  max,
  valueText,
}: {
  label: string;
  value: number;
  max: number;
  valueText: string;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
      <span className="truncate font-medium text-ink">{label}</span>
      <span
        aria-hidden="true"
        className="h-3 overflow-hidden rounded-full bg-mist"
      >
        <span
          className="block h-full rounded-full bg-blue"
          style={{ width: `${barWidthPercent(value, max)}%` }}
        />
      </span>
      <span className="font-semibold tabular-nums text-ink">{valueText}</span>
    </li>
  );
}

/**
 * Agency reports (Phase 8): honest figures computed by the API
 * from my reservations only — completed revenue (last 30 days),
 * confirmed upcoming amount kept separate (not earned yet),
 * occupancy over the next 30 days, demand by status, most rented
 * vehicles, pending backlog. Definitions in docs/PHASE8.md.
 */
export function AgencyReports({
  refreshKey = 0,
}: {
  refreshKey?: number;
}) {
  const { lang, t } = useLanguage();
  const [report, setReport] = useState<AgencyReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setReport(await fetchAgencyReport());
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : t("report.loadError"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const statusTotal = report
    ? STATUS_ORDER.reduce(
        (sum, status) => sum + report.by_status_last_30d[status],
        0,
      )
    : 0;
  const statusMax = report
    ? Math.max(0, ...STATUS_ORDER.map((s) => report.by_status_last_30d[s]))
    : 0;
  const topMax = report
    ? Math.max(
        0,
        ...report.top_vehicles_last_30d.map((v) => v.completed_rentals),
      )
    : 0;

  return (
    <section aria-labelledby="rapports" className="scroll-mt-24">
      <h2
        id="rapports"
        className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
      >
        {t("report.title")}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">{t("report.note")}</p>

      {error ? (
        <div className="mt-5">
          <Alert kind="error">{error}</Alert>
        </div>
      ) : report === null ? (
        <div className="mt-5">
          <Spinner label={t("report.loading")} />
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <ReportCard
              label={t("report.completedRevenue")}
              value={formatMoney(
                report.completed_last_30d.revenue,
                report.currency,
                lang,
              )}
              detail={t("report.completedDetail", {
                count: report.completed_last_30d.rentals,
              })}
            />
            <ReportCard
              label={t("report.confirmedUpcoming")}
              value={formatMoney(
                report.confirmed_upcoming_next_30d.amount,
                report.currency,
                lang,
              )}
              detail={t("report.confirmedDetail", {
                count: report.confirmed_upcoming_next_30d.rentals,
              })}
            />
            <ReportCard
              label={t("report.occupancy")}
              value={formatPercent(report.occupancy_next_30d.rate, lang)}
              detail={
                report.occupancy_next_30d.rate === null
                  ? t("report.occupancyNone")
                  : t("report.occupancyDetail", {
                      booked: report.occupancy_next_30d.booked_vehicle_days,
                      available:
                        report.occupancy_next_30d.available_vehicle_days,
                      vehicles:
                        report.occupancy_next_30d.published_active_vehicles,
                    })
              }
            />
            <ReportCard
              label={t("report.pending")}
              value={String(report.pending.count)}
              detail={
                report.pending.count === 0
                  ? t("report.pendingNone")
                  : t("report.pendingOldest", {
                      age: formatAgeHours(report.pending.oldest_age_hours, lang),
                    })
              }
            />
          </div>

          {statusTotal === 0 ? (
            <p className="mt-6 max-w-2xl leading-relaxed text-muted">
              {t("report.emptyAll")}
            </p>
          ) : (
            <div className="mt-6 grid gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
                  {t("report.byStatusTitle")}
                </h3>
                <ul className="mt-4 space-y-2.5">
                  {STATUS_ORDER.map((status) => (
                    <BarRow
                      key={status}
                      label={reservationStatusLabel(status, lang)}
                      value={report.by_status_last_30d[status]}
                      max={statusMax}
                      valueText={String(report.by_status_last_30d[status])}
                    />
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
                  {t("report.topVehiclesTitle")}
                </h3>
                {report.top_vehicles_last_30d.length === 0 ? (
                  <p className="mt-3 text-sm leading-relaxed text-muted">
                    {t("report.topVehiclesEmpty")}
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {report.top_vehicles_last_30d.map((vehicle) => (
                      <BarRow
                        key={vehicle.vehicle_id}
                        label={`${vehicle.brand} ${vehicle.model} · ${vehicle.plate_number}`}
                        value={vehicle.completed_rentals}
                        max={topMax}
                        valueText={`${t("report.rentalsCount", {
                          count: vehicle.completed_rentals,
                        })} · ${formatMoney(vehicle.revenue, report.currency, lang)}`}
                      />
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
