import { useCallback, useEffect, useState } from "react";
import { Alert, Spinner, btnSecondary } from "./ui";
import { ReservationStatusBadge } from "./ReservationCard";
import { useLanguage } from "../i18n/LanguageContext";
import { localeFor, type Lang } from "../lib/i18n";
import {
  addDaysToKey,
  bucketByDay,
  buildWeek,
  formatDayKey,
  formatWeekRange,
  mondayOfWeek,
  todayKey,
} from "../lib/operations";
import { fetchPlanning } from "../lib/operationsApi";
import {
  formatReservationDate,
  reservationStatusLabel,
  reservationStatusTone,
} from "../lib/reservations";
import type { PlanningReservation, PlanningResult } from "../lib/types";

// Status colour from the semantic tokens (same families as the
// reservation badge): green = confirmed/running, amber = waiting,
// muted = finished.
const toneBorder: Record<string, string> = {
  green: "border-success",
  sand: "border-amber",
  danger: "border-danger",
  muted: "border-line",
};

const LEGEND_STATUSES = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
] as const;

function formatTime(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(localeFor(lang), {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Casablanca",
  }).format(new Date(iso));
}

/**
 * Planning calendar (Phase 8): my reservations week by week, on
 * Moroccan days. Desktop shows 7 columns; on a phone the same days
 * stack as a list (no horizontal scrolling, nothing cut off). The
 * pickups/returns of today + 7 days stay visible whatever week is
 * displayed — the API returns them independently of the window.
 */
export function AgencyPlanning({
  refreshKey = 0,
}: {
  refreshKey?: number;
}) {
  const { lang, t } = useLanguage();
  const [weekStart, setWeekStart] = useState(() => mondayOfWeek(todayKey()));
  const [data, setData] = useState<PlanningResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(
        await fetchPlanning(weekStart, addDaysToKey(weekStart, 6)),
      );
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : t("planning.loadError"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart, lang, refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const today = todayKey();
  const days = data ? bucketByDay(data.reservations, buildWeek(weekStart)) : [];

  const upcomingList = (
    title: string,
    items: PlanningReservation[],
    emptyText: string,
    dateOf: (item: PlanningReservation) => string,
    branchOf: (item: PlanningReservation) => string | null,
  ) => (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
      <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm leading-relaxed text-muted">{emptyText}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className={`rounded-lg border-l-4 bg-mist px-3.5 py-2.5 ${
                toneBorder[reservationStatusTone(item.status)]
              }`}
            >
              <p className="text-sm font-semibold text-ink">
                {item.vehicle.brand} {item.vehicle.model}
                <span className="font-medium text-muted">
                  {" "}
                  · {item.client.full_name}
                </span>
              </p>
              <p className="mt-0.5 text-sm text-muted">
                {formatReservationDate(dateOf(item), lang)} ·{" "}
                {formatTime(dateOf(item), lang)}
                {branchOf(item) ? ` · ${branchOf(item)}` : ""}
              </p>
              <p className="mt-1.5">
                <ReservationStatusBadge status={item.status} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <section aria-labelledby="planning" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2
            id="planning"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("planning.title")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            {t("planning.note")}
          </p>
          <p className="mt-2 font-semibold text-ink">
            {formatWeekRange(weekStart, lang)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btnSecondary}
            onClick={() => setWeekStart((week) => addDaysToKey(week, -7))}
          >
            ← {t("planning.prevWeek")}
          </button>
          <button
            type="button"
            className={btnSecondary}
            onClick={() => setWeekStart(mondayOfWeek(todayKey()))}
          >
            {t("planning.thisWeek")}
          </button>
          <button
            type="button"
            className={btnSecondary}
            onClick={() => setWeekStart((week) => addDaysToKey(week, 7))}
          >
            {t("planning.nextWeek")} →
          </button>
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted">
        {LEGEND_STATUSES.map((status) => (
          <li key={status} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-sm border-l-4 bg-mist ${
                toneBorder[reservationStatusTone(status)]
              }`}
            />
            {reservationStatusLabel(status, lang)}
          </li>
        ))}
      </ul>

      {error ? (
        <div className="mt-5">
          <Alert kind="error">{error}</Alert>
        </div>
      ) : data === null ? (
        <div className="mt-5">
          <Spinner label={t("planning.loading")} />
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {days.map((day) => (
              <div
                key={day.date}
                className={`min-w-0 rounded-2xl border bg-surface p-3 shadow-sm ${
                  day.date === today
                    ? "border-amber"
                    : "border-line"
                }`}
              >
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-bold capitalize text-heading">
                  {formatDayKey(day.date, lang)}
                  {day.date === today && (
                    <span className="rounded-full bg-amber px-2 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.08em] text-navy">
                      {t("planning.today")}
                    </span>
                  )}
                </p>
                {day.reservations.length === 0 ? (
                  <p className="mt-2 text-xs text-muted">
                    {t("planning.emptyDay")}
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {day.reservations.map((item) => (
                      <li
                        key={item.id}
                        className={`rounded-lg border-l-4 bg-mist px-2.5 py-2 text-xs leading-relaxed ${
                          toneBorder[reservationStatusTone(item.status)]
                        }`}
                      >
                        <p className="font-semibold text-ink">
                          {item.vehicle.brand} {item.vehicle.model}
                        </p>
                        <p className="text-muted">
                          {item.client.full_name} · {item.vehicle.plate_number}
                        </p>
                        <p className="text-muted">
                          {reservationStatusLabel(item.status, lang)} ·{" "}
                          {formatTime(item.starts_at, lang)} →{" "}
                          {formatTime(item.ends_at, lang)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          <h3 className="mt-8 font-display text-xl font-extrabold tracking-tight text-heading">
            {t("planning.upcomingTitle")}
          </h3>
          <div className="mt-4 grid gap-5 md:grid-cols-2">
            {upcomingList(
              t("planning.pickupsTitle"),
              data.upcoming.pickups,
              t("planning.noPickups"),
              (item) => item.starts_at,
              (item) => item.pickup_branch_name,
            )}
            {upcomingList(
              t("planning.returnsTitle"),
              data.upcoming.returns,
              t("planning.noReturns"),
              (item) => item.ends_at,
              (item) => item.return_branch_name,
            )}
          </div>
        </>
      )}
    </section>
  );
}
