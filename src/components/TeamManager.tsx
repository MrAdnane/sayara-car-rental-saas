import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { fetchBranches } from "../lib/agencySettingsApi";
import { validateTeamEmail } from "../lib/rental";
import {
  addTeamMember,
  fetchTeam,
  removeTeamMember,
  updateTeamMemberBranches,
} from "../lib/rentalApi";
import type { AgencyBranchDetail, TeamMember } from "../lib/types";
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
 * Team management (Phase 9), rendered only for the owner: agents
 * never see this section (and the API refuses them anyway). An
 * agent is an existing client account added by e-mail — no
 * invitation e-mail exists, the screen says so.
 */
export function TeamManager() {
  const { profile } = useAuth();
  const { lang, t } = useLanguage();
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [branches, setBranches] = useState<AgencyBranchDetail[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [addBranchIds, setAddBranchIds] = useState<string[]>([]);

  const [editingBranchesFor, setEditingBranchesFor] = useState<string | null>(
    null,
  );
  const [editBranchIds, setEditBranchIds] = useState<string[]>([]);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [team, branchList] = await Promise.all([
        fetchTeam(),
        fetchBranches(),
      ]);
      setMembers(team);
      setBranches(branchList);
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : t("team.loadError"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleBranch(
    ids: string[],
    setIds: (next: string[]) => void,
    branchId: string,
    checked: boolean,
  ) {
    setIds(
      checked ? [...ids, branchId] : ids.filter((id) => id !== branchId),
    );
  }

  function branchCheckboxes(
    ids: string[],
    setIds: (next: string[]) => void,
    idPrefix: string,
  ) {
    if (branches.length === 0) return null;
    return (
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-ink">
          {t("team.branches")}
        </legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          {branches.map((branch) => (
            <label
              key={branch.id}
              htmlFor={`${idPrefix}-${branch.id}`}
              className="flex min-h-11 cursor-pointer items-center gap-2.5"
            >
              <input
                id={`${idPrefix}-${branch.id}`}
                type="checkbox"
                checked={ids.includes(branch.id)}
                onChange={(e) =>
                  toggleBranch(ids, setIds, branch.id, e.target.checked)
                }
                className="h-5 w-5 shrink-0 accent-blue"
              />
              <span className="text-sm text-ink">
                {branch.name} · {branch.city}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const error = validateTeamEmail(email, lang);
    setEmailError(error ?? undefined);
    if (error) {
      const target = event.currentTarget.querySelector<HTMLElement>(
        "#equipe-email",
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    setApiError(null);
    setNotice(null);
    try {
      await addTeamMember(email, addBranchIds);
      setShowAdd(false);
      setEmail("");
      setAddBranchIds([]);
      setNotice(t("team.added"));
      await load();
    } catch (addError) {
      setApiError(
        addError instanceof Error ? addError.message : t("team.addError"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveBranches(member: TeamMember) {
    setBusy(true);
    setApiError(null);
    setNotice(null);
    try {
      await updateTeamMemberBranches(member.user_id, editBranchIds);
      setEditingBranchesFor(null);
      setNotice(t("team.branchesSaved"));
      await load();
    } catch (saveError) {
      setApiError(
        saveError instanceof Error ? saveError.message : t("team.addError"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(member: TeamMember) {
    setBusy(true);
    setApiError(null);
    setNotice(null);
    try {
      await removeTeamMember(member.user_id);
      setConfirmRemoveId(null);
      setNotice(t("team.removed"));
      await load();
    } catch (removeError) {
      setApiError(
        removeError instanceof Error
          ? removeError.message
          : t("team.removeError"),
      );
      setConfirmRemoveId(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="mon-equipe" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="mon-equipe"
            className="scroll-mt-24 font-display text-2xl font-extrabold tracking-tight text-heading"
          >
            {t("team.title")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            {t("team.note")}
          </p>
        </div>
        {!showAdd && (
          <button
            type="button"
            onClick={() => {
              setShowAdd(true);
              setApiError(null);
              setNotice(null);
            }}
            className={btnSecondary}
          >
            {t("team.add")}
          </button>
        )}
      </div>

      {notice && (
        <div className="mt-5">
          <Alert kind="success">{notice}</Alert>
        </div>
      )}
      {apiError && !showAdd && (
        <div className="mt-5">
          <Alert kind="error">{apiError}</Alert>
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="mt-5 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
          aria-label={t("team.add")}
        >
          <h3 className="font-display text-xl font-extrabold tracking-tight text-heading">
            {t("team.add")}
          </h3>
          {apiError && (
            <div className="mt-4">
              <Alert kind="error">{apiError}</Alert>
            </div>
          )}
          <div className="mt-5 max-w-md">
            <Field
              id="equipe-email"
              label={t("team.email")}
              type="email"
              value={email}
              error={emailError}
              hint={t("team.addHint")}
              placeholder={t("team.emailPlaceholder")}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {branchCheckboxes(addBranchIds, setAddBranchIds, "equipe-add-branch")}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {t("team.addSubmit")}
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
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
      ) : members === null ? (
        <div className="mt-5">
          <Spinner label={t("team.loading")} />
        </div>
      ) : (
        <ul className="mt-5 space-y-4">
          {members.map((member) => (
            <li
              key={member.user_id}
              className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
                    {member.full_name || member.email}
                    {member.user_id === profile?.id && (
                      <span className="ml-2 align-middle text-sm font-medium text-muted">
                        ({t("team.you")})
                      </span>
                    )}
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    {member.email}
                    {member.phone ? ` · ${member.phone}` : ""}
                  </p>
                  <p className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-mist px-2.5 py-1 text-ink">
                      {member.role === "owner" ? t("team.owner") : t("team.agent")}
                    </span>
                    {member.role === "agent" &&
                      (member.branches.length === 0 ? (
                        <span className="rounded-full bg-mist px-2.5 py-1 text-ink">
                          {t("team.noBranches")}
                        </span>
                      ) : (
                        member.branches.map((branch) => (
                          <span
                            key={branch.id}
                            className="rounded-full bg-mist px-2.5 py-1 text-ink"
                          >
                            {branch.name}
                          </span>
                        ))
                      ))}
                  </p>
                </div>
                {member.role === "agent" && (
                  <div className="flex flex-wrap gap-2">
                    {editingBranchesFor !== member.user_id && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBranchesFor(member.user_id);
                          setEditBranchIds(member.branches.map((b) => b.id));
                          setConfirmRemoveId(null);
                          setApiError(null);
                          setNotice(null);
                        }}
                        className={btnSecondary}
                      >
                        {t("team.editBranches")}
                      </button>
                    )}
                    {confirmRemoveId !== member.user_id && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRemoveId(member.user_id);
                          setEditingBranchesFor(null);
                          setApiError(null);
                          setNotice(null);
                        }}
                        className={btnDanger}
                      >
                        {t("team.remove")}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {editingBranchesFor === member.user_id && (
                <div className="mt-4 rounded-xl border border-line bg-cloud p-4">
                  {branchCheckboxes(
                    editBranchIds,
                    setEditBranchIds,
                    `equipe-edit-branch-${member.user_id}`,
                  )}
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveBranches(member)}
                      className={btnPrimary}
                    >
                      {t("team.saveBranches")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBranchesFor(null)}
                      className={btnQuiet}
                    >
                      {t("common.cancel")}
                    </button>
                  </div>
                </div>
              )}

              {confirmRemoveId === member.user_id && (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-danger/50 bg-danger-bg px-4 py-3">
                  <p className="text-sm font-medium text-danger">
                    {t("team.confirmRemove", {
                      name: member.full_name || member.email,
                      email: member.email,
                    })}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemove(member)}
                    className={btnDanger}
                  >
                    {t("team.confirmYes")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveId(null)}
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
