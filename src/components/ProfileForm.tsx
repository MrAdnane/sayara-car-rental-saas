import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { changeMyPassword, updateMyProfile } from "../lib/rentalApi";
import {
  validatePasswordChange,
  validateProfile,
  type FieldErrors,
} from "../lib/validation";
import { Alert, Field, btnPrimary } from "./ui";

/**
 * My profile (Phase 9): name + phone edit and password change,
 * for any signed-in user. The e-mail is the login identity and is
 * shown read-only. After a profile save the AuthContext refreshes,
 * so the header and greeting use the new name immediately.
 */
export function ProfileForm() {
  const { profile, refresh } = useAuth();
  const { lang, t } = useLanguage();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<FieldErrors>({});
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Seed the form from the loaded profile (and after a refresh).
  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name ?? "");
      setPhone(profile.phone ?? "");
    }
  }, [profile]);

  if (!profile) return null;

  function focusFirstError(
    form: HTMLFormElement,
    fieldErrors: FieldErrors,
    ids: Record<string, string>,
  ) {
    const firstKey = Object.keys(ids).find((key) => fieldErrors[key]);
    const target = firstKey
      ? form.querySelector<HTMLElement>(`#${ids[firstKey]}`)
      : null;
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target?.focus({ preventScroll: true });
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateProfile({ fullName, phone }, lang);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(event.currentTarget, nextErrors, {
        fullName: "profil-nom",
        phone: "profil-telephone",
      });
      return;
    }
    setBusy(true);
    setApiError(null);
    setSaved(false);
    try {
      await updateMyProfile({ fullName, phone });
      await refresh();
      setSaved(true);
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : t("profile.saveError"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validatePasswordChange(
      { current, next, confirm },
      lang,
    );
    setPasswordErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(event.currentTarget, nextErrors, {
        current: "profil-mdp-actuel",
        next: "profil-mdp-nouveau",
        confirm: "profil-mdp-confirm",
      });
      return;
    }
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordSaved(false);
    try {
      await changeMyPassword({ current, next });
      setCurrent("");
      setNext("");
      setConfirm("");
      setPasswordSaved(true);
    } catch (error) {
      setPasswordError(
        error instanceof Error ? error.message : t("profile.passwordError"),
      );
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="mt-5 space-y-6">
      <form
        onSubmit={handleProfileSubmit}
        className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
        aria-label={t("dash.profile")}
      >
        <p className="text-sm leading-relaxed text-muted">
          {t("profile.note")}
        </p>
        {apiError && (
          <div className="mt-4">
            <Alert kind="error">{apiError}</Alert>
          </div>
        )}
        {saved && (
          <div className="mt-4">
            <Alert kind="success">{t("profile.saved")}</Alert>
          </div>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field
            id="profil-nom"
            label={t("profile.fullName")}
            value={fullName}
            error={errors.fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              setSaved(false);
            }}
          />
          <Field
            id="profil-email"
            label={t("profile.email")}
            type="email"
            value={profile.email}
            readOnly
            disabled
          />
          <Field
            id="profil-telephone"
            label={t("profile.phone")}
            type="tel"
            value={phone}
            error={errors.phone}
            placeholder={t("profile.phonePlaceholder")}
            onChange={(e) => {
              setPhone(e.target.value);
              setSaved(false);
            }}
          />
        </div>
        <div className="mt-5">
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy ? t("profile.saving") : t("profile.save")}
          </button>
        </div>
      </form>

      <form
        onSubmit={handlePasswordSubmit}
        className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
        aria-label={t("profile.passwordTitle")}
      >
        <h3 className="font-display text-lg font-extrabold tracking-tight text-heading">
          {t("profile.passwordTitle")}
        </h3>
        {passwordError && (
          <div className="mt-4">
            <Alert kind="error">{passwordError}</Alert>
          </div>
        )}
        {passwordSaved && (
          <div className="mt-4">
            <Alert kind="success">{t("profile.passwordSaved")}</Alert>
          </div>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <Field
            id="profil-mdp-actuel"
            label={t("profile.currentPassword")}
            type="password"
            autoComplete="current-password"
            value={current}
            error={passwordErrors.current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <Field
            id="profil-mdp-nouveau"
            label={t("profile.newPassword")}
            type="password"
            autoComplete="new-password"
            value={next}
            error={passwordErrors.next}
            hint={t("profile.passwordHint")}
            onChange={(e) => setNext(e.target.value)}
          />
          <Field
            id="profil-mdp-confirm"
            label={t("profile.confirmPassword")}
            type="password"
            autoComplete="new-password"
            value={confirm}
            error={passwordErrors.confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <div className="mt-5">
          <button type="submit" disabled={passwordBusy} className={btnPrimary}>
            {passwordBusy
              ? t("profile.passwordSaving")
              : t("profile.passwordSave")}
          </button>
        </div>
      </form>
    </div>
  );
}
