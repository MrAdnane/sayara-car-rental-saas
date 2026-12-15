import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Field, Spinner, btnQuiet } from "./ui";
import { formatMad } from "../lib/catalogue";
import {
  fetchAgencyClientDetail,
  fetchAgencyClients,
} from "../lib/clientsApi";
import { summarizeClients } from "../lib/agencyClients";
import { formatReservationDate } from "../lib/reservations";
import { ReservationStatusBadge } from "./ReservationCard";
import type { AgencyClient, AgencyClientDetail } from "../lib/types";
import { useLanguage } from "../i18n/LanguageContext";

/**
 * Agency client files (v1.1): derived by the API from reservations
 * with MY agency only. Search runs server-side (name / e-mail /
 * phone); expanding a file lists that client's reservations with
 * this agency only. No activate/deactivate button: client accounts
 * belong to the platform, and the note under the title says so.
 */
export function AgencyClients() {
  const { lang, t } = useLanguage();
  const [search, setSearch] = useState("");
  const [clients, setClients] = useState<AgencyClient[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<
    Record<string, AgencyClientDetail | "loading" | "error">
  >({});
  // Ignore stale answers when the search term changes quickly.
  const requestRef = useRef(0);

  const load = useCallback(
    async (term: string) => {
      const requestId = ++requestRef.current;
      try {
        const data = await fetchAgencyClients(term);
        if (requestRef.current !== requestId) return;
        setClients(data);
        setError(null);
      } catch (loadError) {
        if (requestRef.current !== requestId) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : t("clients.loadError"),
        );
        setClients([]);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  // Small debounce: one request per pause in typing, not per key.
  useEffect(() => {
    const timer = setTimeout(() => void load(search), 300);
    return () => clearTimeout(timer);
  }, [search, load]);

  async function toggleDetail(client: AgencyClient) {
    if (expandedId === client.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(client.id);
    if (details[client.id] && details[client.id] !== "error") return;
    setDetails((current) => ({ ...current, [client.id]: "loading" }));
    try {
      const detail = await fetchAgencyClientDetail(client.id);
      setDetails((current) => ({ ...current, [client.id]: detail }));
    } catch {
      setDetails((current) => ({ ...current, [client.id]: "error" }));
    }
  }

  const summary = clients ? summarizeClients(clients) : null;

  return (
    <section aria-labelledby="mes-clients" className="scroll-mt-24">
      <h2
        id="mes-clients"
        className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
      >
        {t("clients.title")}
      </h2>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
        {t("clients.note")}
      </p>

      <div className="mt-5 max-w-md">
        <Field
          id="clients-search"
          label={t("clients.searchLabel")}
          type="search"
          value={search}
          placeholder={t("clients.searchPlaceholder")}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error ? (
        <div className="mt-5">
          <Alert kind="error">{error}</Alert>
        </div>
      ) : clients === null ? (
        <div className="mt-5">
          <Spinner label={t("clients.loading")} />
        </div>
      ) : clients.length === 0 ? (
        <p className="mt-5 leading-relaxed text-muted">
          {search.trim()
            ? t("clients.emptySearch", { search: search.trim() })
            : t("clients.empty")}
        </p>
      ) : (
        <>
          {summary && (
            <p className="mt-5 text-sm text-muted">
              {t("clients.reservationsCount", {
                count: clients.reduce(
                  (sum, client) => sum + client.reservations_count,
                  0,
                ),
              })}
              {" · "}
              {t("clients.completedCount", {
                count: summary.completedRentals,
              })}
              {" · "}
              {t("clients.totalSpent")} :{" "}
              <strong className="text-heading">
                {formatMad(summary.totalSpentCompleted, lang)}
              </strong>
            </p>
          )}
          <div className="mt-4 space-y-4">
            {clients.map((client) => {
              const detail = details[client.id];
              const expanded = expandedId === client.id;
              return (
                <article
                  key={client.id}
                  className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-xl font-extrabold tracking-tight text-heading">
                        {client.full_name}
                      </h3>
                      <p className="mt-1 text-sm text-muted">
                        {client.phone ?? t("clients.noPhone")} ·{" "}
                        {client.email}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
                        {t("clients.totalSpent")}
                      </p>
                      <p className="font-display text-xl font-extrabold text-heading">
                        {formatMad(client.total_spent_completed, lang)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-muted">
                    {t("clients.reservationsCount", {
                      count: client.reservations_count,
                    })}
                    {" · "}
                    {t("clients.completedCount", {
                      count: client.completed_count,
                    })}
                    {client.last_reservation_starts_at
                      ? ` · ${t("clients.lastReservation", {
                          date: formatReservationDate(
                            client.last_reservation_starts_at,
                            lang,
                          ),
                        })}`
                      : ""}
                  </p>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    className={`${btnQuiet} mt-2 text-sm`}
                    onClick={() => void toggleDetail(client)}
                  >
                    {expanded
                      ? t("clients.hideDetail")
                      : t("clients.showDetail")}
                  </button>

                  {expanded &&
                    (detail === "loading" || detail === undefined ? (
                      <div className="mt-3">
                        <Spinner label={t("clients.detailLoading")} />
                      </div>
                    ) : detail === "error" ? (
                      <div className="mt-3">
                        <Alert kind="error">{t("clients.detailError")}</Alert>
                      </div>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {detail.reservations.map((reservation) => (
                          <li
                            key={reservation.id}
                            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-2.5 text-sm"
                          >
                            <span className="font-semibold text-ink">
                              {reservation.vehicle.brand}{" "}
                              {reservation.vehicle.model}
                            </span>
                            <span className="text-muted">
                              {formatReservationDate(
                                reservation.starts_at,
                                lang,
                              )}{" "}
                              →{" "}
                              {formatReservationDate(
                                reservation.ends_at,
                                lang,
                              )}
                            </span>
                            <ReservationStatusBadge
                              status={reservation.status}
                            />
                            <span className="font-medium text-ink">
                              {formatMad(reservation.total_price, lang)}
                            </span>
                            <Link
                              to={`/reservations/${reservation.id}/document`}
                              className={`${btnQuiet} ml-auto text-sm`}
                            >
                              {t("reservation.document")}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ))}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
