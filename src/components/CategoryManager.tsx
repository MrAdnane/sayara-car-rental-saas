import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLanguage } from "../i18n/LanguageContext";
import { categoryLabel } from "../lib/i18n";
import { validateCategoryName } from "../lib/rental";
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  renameCategory,
} from "../lib/rentalApi";
import type { AgencyCategoryDetail } from "../lib/types";
import {
  Alert,
  Field,
  Spinner,
  btnDanger,
  btnPrimary,
  btnQuiet,
  btnSecondary,
} from "./ui";

/**
 * Vehicle categories of my agency (Phase 9). Any member reads the
 * list; only the owner writes (the API enforces it, `readOnly`
 * hides the controls for agents). `onChanged` reloads the fleet so
 * the vehicle form's category select is current immediately.
 */
export function CategoryManager({
  readOnly,
  onChanged,
}: {
  readOnly: boolean;
  onChanged: () => Promise<void>;
}) {
  const { lang, t } = useLanguage();
  const [categories, setCategories] = useState<AgencyCategoryDetail[] | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AgencyCategoryDetail | "new" | null>(
    null,
  );
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [apiError, setApiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setCategories(await fetchCategories());
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : t("categoryAdmin.loadError"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  function openForm(category: AgencyCategoryDetail | "new") {
    setEditing(category);
    setName(category === "new" ? "" : category.name);
    setNameError(undefined);
    setApiError(null);
    setNotice(null);
    setConfirmDeleteId(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const error = validateCategoryName(name, lang);
    setNameError(error ?? undefined);
    if (error) {
      const target = event.currentTarget.querySelector<HTMLElement>(
        "#categorie-nom",
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    setApiError(null);
    try {
      if (editing === "new") {
        await createCategory(name);
      } else if (editing) {
        await renameCategory(editing.id, name);
      }
      setEditing(null);
      setNotice(t("categoryAdmin.saved"));
      await Promise.all([load(), onChanged()]);
    } catch (saveError) {
      setApiError(
        saveError instanceof Error
          ? saveError.message
          : t("categoryAdmin.saveError"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(category: AgencyCategoryDetail) {
    setBusy(true);
    setApiError(null);
    setNotice(null);
    try {
      await deleteCategory(category.id);
      setConfirmDeleteId(null);
      setNotice(t("categoryAdmin.deleted"));
      await Promise.all([load(), onChanged()]);
    } catch (deleteError) {
      // Includes the 409 "still used by N vehicle(s)" explanation.
      setApiError(
        deleteError instanceof Error
          ? deleteError.message
          : t("categoryAdmin.deleteError"),
      );
      setConfirmDeleteId(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="mes-categories" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="mes-categories"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("categoryAdmin.title")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            {t("categoryAdmin.note")}
            {readOnly ? ` ${t("categoryAdmin.readOnlyNote")}` : ""}
          </p>
        </div>
        {!readOnly && editing === null && (
          <button
            type="button"
            onClick={() => openForm("new")}
            className={btnSecondary}
          >
            {t("categoryAdmin.add")}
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
          aria-label={
            editing === "new" ? t("categoryAdmin.add") : t("fleet.edit")
          }
        >
          <h3 className="font-display text-xl font-extrabold tracking-tight text-heading">
            {editing === "new" ? t("categoryAdmin.add") : t("fleet.edit")}
          </h3>
          {apiError && (
            <div className="mt-4">
              <Alert kind="error">{apiError}</Alert>
            </div>
          )}
          <div className="mt-5 max-w-md">
            <Field
              id="categorie-nom"
              label={t("categoryAdmin.name")}
              value={name}
              error={nameError}
              placeholder={t("categoryAdmin.namePlaceholder")}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? t("categoryAdmin.saving") : t("categoryAdmin.save")}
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
      ) : categories === null ? (
        <div className="mt-5">
          <Spinner label={t("categoryAdmin.loading")} />
        </div>
      ) : categories.length === 0 ? (
        <p className="mt-4 leading-relaxed text-muted">
          {t("categoryAdmin.empty")}
        </p>
      ) : (
        <ul className="mt-5 space-y-4">
          {categories.map((category) => (
            <li
              key={category.id}
              className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
                    {categoryLabel(lang, category.name)}
                  </h3>
                  <p className="mt-2">
                    <span className="rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink">
                      {t("categoryAdmin.vehiclesCount", {
                        count: category.vehicles_count,
                      })}
                    </span>
                  </p>
                </div>
                {!readOnly && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openForm(category)}
                      className={btnSecondary}
                    >
                      {t("fleet.edit")}
                    </button>
                    {confirmDeleteId !== category.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(category.id);
                          setApiError(null);
                          setNotice(null);
                        }}
                        className={btnDanger}
                      >
                        {t("categoryAdmin.delete")}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {!readOnly && confirmDeleteId === category.id && (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-danger/50 bg-danger-bg px-4 py-3">
                  <p className="text-sm font-medium text-danger">
                    {t("categoryAdmin.confirmDelete", {
                      name: categoryLabel(lang, category.name),
                    })}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(category)}
                    className={btnDanger}
                  >
                    {t("categoryAdmin.confirmYes")}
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
