import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Field,
  Spinner,
  btnDanger,
  btnPrimary,
  btnQuiet,
  btnSecondary,
} from "./ui";
import { useLanguage } from "../i18n/LanguageContext";
import {
  branchFormFromBranch,
  validateBranchForm,
  type BranchFormErrors,
  type BranchFormValues,
} from "../lib/agencySettings";
import {
  createBranch,
  deleteBranch,
  fetchBranches,
  updateBranch,
} from "../lib/agencySettingsApi";
import type { AgencyBranchDetail } from "../lib/types";

const EMPTY_FORM: BranchFormValues = {
  name: "",
  city: "",
  address: "",
  phone: "",
};

const FIELD_IDS: Record<keyof BranchFormValues, string> = {
  name: "succ-nom",
  city: "succ-ville",
  address: "succ-adresse",
  phone: "succ-telephone",
};

/**
 * Branch management (Phase 7): pickup/return points of my agency.
 * The API refuses to delete a branch still used by a vehicle or a
 * reservation (409 with the counts); that message is shown as-is.
 * `onChanged` reloads the fleet so the vehicle form's branch select
 * picks up new/renamed branches immediately.
 */
export function BranchManager({
  onChanged,
  readOnly = false,
}: {
  onChanged: () => Promise<void>;
  /** Agents read branches; only the owner writes (Phase 9 matrix). */
  readOnly?: boolean;
}) {
  const { lang, t } = useLanguage();
  const [branches, setBranches] = useState<AgencyBranchDetail[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AgencyBranchDetail | "new" | null>(
    null,
  );
  const [values, setValues] = useState<BranchFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<BranchFormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setBranches(await fetchBranches());
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : t("branch.loadError"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  function openForm(branch: AgencyBranchDetail | "new") {
    setEditing(branch);
    setValues(branch === "new" ? EMPTY_FORM : branchFormFromBranch(branch));
    setErrors({});
    setApiError(null);
    setNotice(null);
    setConfirmDeleteId(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const nextErrors = validateBranchForm(values, lang);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = (
        Object.keys(FIELD_IDS) as (keyof BranchFormValues)[]
      ).find((key) => nextErrors[key]);
      const target = firstKey
        ? form.querySelector<HTMLElement>(`#${FIELD_IDS[firstKey]}`)
        : null;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    setApiError(null);
    try {
      if (editing === "new") {
        await createBranch(values);
      } else if (editing) {
        await updateBranch(editing.id, values);
      }
      setEditing(null);
      setNotice(t("branch.saved"));
      await Promise.all([load(), onChanged()]);
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : t("branch.saveError"),
      );
      requestAnimationFrame(() => {
        const alert = form.querySelector<HTMLElement>('[role="alert"]');
        alert?.scrollIntoView({ behavior: "smooth", block: "center" });
        alert?.focus({ preventScroll: true });
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(branch: AgencyBranchDetail) {
    setBusy(true);
    setApiError(null);
    setNotice(null);
    try {
      await deleteBranch(branch.id);
      setConfirmDeleteId(null);
      setNotice(t("branch.deleted"));
      await Promise.all([load(), onChanged()]);
    } catch (error) {
      // Includes the 409 "still used, reassign first" explanation.
      setApiError(
        error instanceof Error ? error.message : t("branch.deleteError"),
      );
      setConfirmDeleteId(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="mes-succursales" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="mes-succursales"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("branch.title")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            {t("branch.note")}
            {readOnly ? ` ${t("branch.readOnlyNote")}` : ""}
          </p>
        </div>
        {!readOnly && editing === null && (
          <button
            type="button"
            onClick={() => openForm("new")}
            className={btnSecondary}
          >
            {t("branch.add")}
          </button>
        )}
      </div>

      {notice && (
        <div className="mt-5">
          <Alert kind="success">{notice}</Alert>
        </div>
      )}
      {apiError && editing === null && (
        <div className="mt-5">
          <Alert kind="error">{apiError}</Alert>
        </div>
      )}

      {!readOnly && editing !== null && (
        <form
          onSubmit={handleSubmit}
          className="mt-5 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
          aria-label={editing === "new" ? t("branch.add") : t("branch.edit")}
        >
          <h3 className="font-display text-xl font-extrabold tracking-tight text-heading">
            {editing === "new" ? t("branch.add") : t("branch.edit")}
          </h3>
          {apiError && (
            <div className="mt-4">
              <Alert kind="error">{apiError}</Alert>
            </div>
          )}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field
              id={FIELD_IDS.name}
              label={t("branch.name")}
              value={values.name}
              error={errors.name}
              placeholder={t("branch.namePlaceholder")}
              onChange={(e) => setValues({ ...values, name: e.target.value })}
            />
            <Field
              id={FIELD_IDS.city}
              label={t("branch.city")}
              value={values.city}
              error={errors.city}
              onChange={(e) => setValues({ ...values, city: e.target.value })}
            />
            <Field
              id={FIELD_IDS.address}
              label={t("branch.address")}
              value={values.address}
              error={errors.address}
              onChange={(e) =>
                setValues({ ...values, address: e.target.value })
              }
            />
            <Field
              id={FIELD_IDS.phone}
              label={t("branch.phone")}
              type="tel"
              value={values.phone}
              error={errors.phone}
              placeholder={t("branch.phonePlaceholder")}
              onChange={(e) => setValues({ ...values, phone: e.target.value })}
            />
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? t("branch.saving") : t("branch.save")}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className={btnQuiet}
            >
              {t("common.cancel")}
            </button>
          </div>
        </form>
      )}

      {loadError ? (
        <div className="mt-5">
          <Alert kind="error">{loadError}</Alert>
        </div>
      ) : branches === null ? (
        <div className="mt-5">
          <Spinner label={t("branch.loading")} />
        </div>
      ) : branches.length === 0 ? (
        <p className="mt-4 leading-relaxed text-muted">{t("branch.empty")}</p>
      ) : (
        <ul className="mt-5 space-y-4">
          {branches.map((branch) => (
            <li
              key={branch.id}
              className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
                    {branch.name}
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    {branch.city}
                    {branch.address ? ` · ${branch.address}` : ""}
                    {branch.phone ? ` · ${branch.phone}` : ""}
                  </p>
                  <p className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-mist px-2.5 py-1 text-ink">
                      {t("branch.vehiclesCount", {
                        count: branch.vehicles_count,
                      })}
                    </span>
                    <span className="rounded-full bg-mist px-2.5 py-1 text-ink">
                      {t("branch.upcomingCount", {
                        count: branch.upcoming_reservations_count,
                      })}
                    </span>
                  </p>
                </div>
                {!readOnly && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openForm(branch)}
                    className={btnSecondary}
                  >
                    {t("fleet.edit")}
                  </button>
                  {confirmDeleteId !== branch.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(branch.id);
                        setApiError(null);
                        setNotice(null);
                      }}
                      className={btnDanger}
                    >
                      {t("branch.delete")}
                    </button>
                  )}
                </div>
                )}
              </div>
              {!readOnly && confirmDeleteId === branch.id && (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-danger/50 bg-danger-bg px-4 py-3">
                  <p className="text-sm font-medium text-danger">
                    {t("branch.confirmDelete", {
                      name: branch.name,
                      city: branch.city,
                    })}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(branch)}
                    className={btnDanger}
                  >
                    {t("branch.confirmYes")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className={btnQuiet}
                  >
                    {t("fleet.keep")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
