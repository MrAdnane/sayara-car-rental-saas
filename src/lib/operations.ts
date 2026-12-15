// Pure planning / report / notification logic (Phase 8): calendar
// day arithmetic in the agency timezone, week building, bucketing
// reservations into days, and small formatting helpers for the
// report bars. No React, no network — unit-tested in
// operations.test.ts. The API computes the figures; this layer only
// lays them out honestly.

import { localeFor, translate, type Lang } from "./i18n";
import type { AppNotification, PlanningReservation } from "./types";

export const AGENCY_TIME_ZONE = "Africa/Casablanca";

/**
 * Calendar day ("2026-12-15") of an instant in Morocco. A pickup
 * stored as 2026-06-15T23:30Z is already June 16 in Casablanca
 * (UTC+1 outside Ramadan), so the planning must bucket it on the
 * 16th — the browser's own timezone is never used here.
 */
export function localDateKey(
  iso: string,
  timeZone: string = AGENCY_TIME_ZONE,
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

/** Today in Morocco, as a YYYY-MM-DD key. */
export function todayKey(now: Date = new Date()): string {
  return localDateKey(now.toISOString());
}

/** Add whole days to a YYYY-MM-DD key (pure calendar arithmetic). */
export function addDaysToKey(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/**
 * Monday of the week containing a day key. Weeks start on Monday
 * (French convention); a Sunday belongs to the week that started
 * the Monday before.
 */
export function mondayOfWeek(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  // getUTCDay: 0 = Sunday ... 6 = Saturday. Days since Monday:
  const sinceMonday = (weekday + 6) % 7;
  return addDaysToKey(key, -sinceMonday);
}

/** The 7 day keys (Monday..Sunday) of the week containing `key`. */
export function buildWeek(key: string): string[] {
  const monday = mondayOfWeek(key);
  return Array.from({ length: 7 }, (_, index) => addDaysToKey(monday, index));
}

export interface PlanningDay {
  date: string;
  reservations: PlanningReservation[];
}

/**
 * Put each reservation on every local day it covers, restricted to
 * the displayed days. The return instant is exclusive: a return at
 * exactly local midnight belongs to the previous day (the car is
 * back before that day starts), hence ends_at - 1ms.
 */
export function bucketByDay(
  reservations: PlanningReservation[],
  dayKeys: string[],
): PlanningDay[] {
  const days: PlanningDay[] = dayKeys.map((date) => ({
    date,
    reservations: [],
  }));
  const byKey = new Map(days.map((day) => [day.date, day]));

  for (const reservation of reservations) {
    const first = localDateKey(reservation.starts_at);
    const last = localDateKey(
      new Date(new Date(reservation.ends_at).getTime() - 1).toISOString(),
    );
    for (const day of days) {
      if (day.date >= first && day.date <= last) {
        byKey.get(day.date)?.reservations.push(reservation);
      }
    }
  }

  for (const day of days) {
    day.reservations.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }
  return days;
}

/** "lun. 14" / "Mon 14" for a day key, without timezone drift. */
export function formatDayKey(key: string, lang: Lang = "fr"): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Intl.DateTimeFormat(localeFor(lang), {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** Week range label: "14 déc. – 20 déc. 2026". */
export function formatWeekRange(
  mondayKey: string,
  lang: Lang = "fr",
): string {
  const sundayKey = addDaysToKey(mondayKey, 6);
  const format = (key: string, withYear: boolean) => {
    const [year, month, day] = key.split("-").map(Number);
    return new Intl.DateTimeFormat(localeFor(lang), {
      day: "numeric",
      month: "short",
      ...(withYear ? { year: "numeric" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, day)));
  };
  return `${format(mondayKey, false)} – ${format(sundayKey, true)}`;
}

/**
 * Occupancy rate (0..1) as a percentage, or "—" when the API
 * returned null (no published active vehicle: no honest rate).
 */
export function formatPercent(
  rate: number | null,
  lang: Lang = "fr",
): string {
  if (rate === null) return "—";
  return new Intl.NumberFormat(localeFor(lang), {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(rate);
}

/** Bar width in percent for the report's div bars, clamped 0..100. */
export function barWidthPercent(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.min(100, Math.round((value / max) * 100));
}

/** "3 h" / "2 j 4 h" — age of the oldest pending request. */
export function formatAgeHours(
  hours: number | null,
  lang: Lang = "fr",
): string {
  if (hours === null) return "—";
  if (hours < 1) {
    return translate(lang, "report.ageMinutes", {
      count: Math.max(1, Math.round(hours * 60)),
    });
  }
  if (hours < 24) {
    return translate(lang, "report.ageHours", {
      count: Math.round(hours),
    });
  }
  const days = Math.floor(hours / 24);
  const rest = Math.round(hours - days * 24);
  return rest > 0
    ? translate(lang, "report.ageDaysHours", { days, hours: rest })
    : translate(lang, "report.ageDays", { days });
}

/**
 * Where a notification item leads: an anchor that already exists
 * on the role's home screen. No dead links.
 */
export function notificationTarget(
  notification: Pick<AppNotification, "type">,
): string {
  switch (notification.type) {
    case "pickup_today":
      return "planning";
    case "pending_reservation":
      return "reservations-recues";
    case "document_expired":
    case "document_missing":
    case "document_expiring":
    case "maintenance_overdue":
    case "maintenance_due_soon":
      return "ma-flotte";
    case "agency_requests_pending":
      return "demandes-agences";
    default:
      // Client items live next to the reservation list.
      return "mes-reservations";
  }
}
