import { useCallback, useEffect, useState } from "react";
import { Alert, Spinner } from "./ui";
import { useLanguage } from "../i18n/LanguageContext";
import { translate, type Lang } from "../lib/i18n";
import {
  documentTypeLabel,
  formatDocumentDate,
  maintenanceDueLabel,
  maintenanceTypeLabel,
} from "../lib/fleet";
import { notificationTarget } from "../lib/operations";
import { fetchNotifications } from "../lib/operationsApi";
import type { AppNotification } from "../lib/types";

// Colour family per type, from the semantic tokens.
const toneClass: Record<AppNotification["type"], string> = {
  pickup_today: "border-amber bg-warning-bg text-ink",
  pending_reservation: "border-amber bg-warning-bg text-ink",
  document_expired: "border-danger bg-danger-bg text-danger",
  document_missing: "border-danger bg-danger-bg text-danger",
  document_expiring: "border-amber bg-warning-bg text-ink",
  maintenance_overdue: "border-danger bg-danger-bg text-danger",
  maintenance_due_soon: "border-amber bg-warning-bg text-ink",
  reservation_confirmed: "border-success bg-success-bg text-success",
  reservation_rejected: "border-danger bg-danger-bg text-danger",
  pickup_tomorrow: "border-amber bg-warning-bg text-ink",
  agency_requests_pending: "border-amber bg-warning-bg text-ink",
};

function notificationText(item: AppNotification, lang: Lang): string {
  const vehicle = item.plate_number
    ? `${item.vehicle_name} (${item.plate_number})`
    : (item.vehicle_name ?? "");
  const document = item.document_type
    ? documentTypeLabel(item.document_type, lang)
    : "";
  switch (item.type) {
    case "pickup_today":
      return translate(lang, "notif.pickupToday", {
        vehicle,
        client: item.client_name ?? "",
      });
    case "pending_reservation":
      return translate(lang, "notif.pending", {
        vehicle,
        client: item.client_name ?? "",
      });
    case "document_expired":
      return translate(lang, "notif.docExpired", {
        vehicle,
        document,
        date: formatDocumentDate(item.expires_at ?? null, lang),
      });
    case "document_missing":
      return translate(lang, "notif.docMissing", { vehicle, document });
    case "document_expiring":
      return translate(lang, "notif.docExpiring", {
        vehicle,
        document,
        days: item.days_remaining ?? 0,
        date: formatDocumentDate(item.expires_at ?? null, lang),
      });
    case "maintenance_overdue":
    case "maintenance_due_soon":
      return translate(
        lang,
        item.type === "maintenance_overdue"
          ? "notif.maintenanceOverdue"
          : "notif.maintenanceDueSoon",
        {
          vehicle,
          type: item.maintenance_type
            ? maintenanceTypeLabel(item.maintenance_type, lang)
            : "",
          due:
            maintenanceDueLabel(
              {
                due: {
                  status:
                    item.type === "maintenance_overdue"
                      ? "overdue"
                      : "due_soon",
                  km_remaining: item.km_remaining ?? null,
                  days_remaining: item.days_remaining ?? null,
                },
              },
              lang,
            ) ?? "",
        },
      );
    case "reservation_confirmed":
      return translate(lang, "notif.confirmed", {
        vehicle,
        agency: item.agency_name ?? "",
      });
    case "reservation_rejected":
      return translate(lang, "notif.rejected", {
        vehicle,
        agency: item.agency_name ?? "",
      });
    case "pickup_tomorrow":
      return translate(lang, "notif.pickupTomorrow", {
        vehicle,
        agency: item.agency_name ?? "",
      });
    case "agency_requests_pending":
      return translate(lang, "notif.agencyRequests", {
        count: item.count ?? 0,
      });
  }
}

/**
 * Derived notifications (Phase 8): a bell + count badge and the
 * list, computed by the API from the current data. No read/unread
 * state and no e-mail — an item exists exactly while the fact
 * behind it is true, and each item links to the existing section
 * where it is handled.
 */
export function NotificationPanel({
  refreshKey = 0,
}: {
  refreshKey?: number;
}) {
  const { lang, t } = useLanguage();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await fetchNotifications());
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : t("notif.loadError"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section
      aria-labelledby="notifications"
      className="scroll-mt-24 rounded-2xl border border-line border-t-4 border-t-amber bg-surface p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-mist text-amber-ink"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9" />
            <path d="M10 20a2.2 2.2 0 0 0 4 0" />
          </svg>
        </span>
        <h2
          id="notifications"
          className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
        >
          {t("notif.title")}
        </h2>
        {items !== null && items.length > 0 && (
          <span
            aria-label={t("notif.countAria", { count: items.length })}
            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-amber px-2 text-sm font-bold text-navy"
          >
            {items.length}
          </span>
        )}
      </div>
      <p className="mt-2 max-w-2xl text-sm text-muted">{t("notif.note")}</p>

      {error ? (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      ) : items === null ? (
        <div className="mt-4">
          <Spinner label={t("notif.loading")} />
        </div>
      ) : items.length === 0 ? (
        <p className="mt-3 leading-relaxed text-muted">{t("notif.empty")}</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <a
                href={`#${notificationTarget(item)}`}
                className={`flex min-h-11 items-center rounded-lg border-l-4 px-4 py-2.5 text-sm leading-relaxed transition hover:brightness-105 ${toneClass[item.type]}`}
              >
                {notificationText(item, lang)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
