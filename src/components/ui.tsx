import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { useLanguage } from "../i18n/LanguageContext";
import { agencyStatusLabel } from "../lib/roles";
import type { AgencyStatus } from "../lib/types";

/*
 * Shared UI for Sayara — premium night identity: deep navy, rich
 * blue actions, warm amber accents, semantic surface tokens
 * that flip between light and dark (see index.css).
 * See docs/DESIGN.md.
 */
export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue px-5 py-2.5 text-[0.95rem] font-semibold text-white shadow-sm transition hover:bg-blue-hover disabled:cursor-not-allowed disabled:opacity-55";
export const btnSecondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-heading/25 bg-surface px-5 py-2.5 text-[0.95rem] font-semibold text-heading transition hover:border-heading hover:bg-mist disabled:cursor-not-allowed disabled:opacity-55";
export const btnQuiet =
  "inline-flex min-h-11 items-center justify-center px-3 py-2 text-[0.95rem] font-medium text-ink underline decoration-line decoration-2 underline-offset-4 transition hover:decoration-amber disabled:cursor-not-allowed disabled:opacity-55";
export const btnDanger =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-danger/50 bg-transparent px-4 py-2 text-sm font-semibold text-danger transition hover:bg-danger-bg disabled:cursor-not-allowed disabled:opacity-55";
export const btnSmallPrimary =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-blue px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-hover disabled:cursor-not-allowed disabled:opacity-55";
export const btnOnDark =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-[0.95rem] font-semibold text-navy transition hover:bg-blue-pale disabled:cursor-not-allowed disabled:opacity-55";
export const btnGhostDark =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/40 px-5 py-2.5 text-[0.95rem] font-semibold text-white transition hover:border-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-55";

/** Uppercase micro-label above headlines. */
export function Eyebrow({
  children,
  onDark = false,
}: {
  children: ReactNode;
  onDark?: boolean;
}) {
  return (
    <p
      className={`text-[0.72rem] font-bold uppercase tracking-[0.22em] ${
        onDark ? "text-amber" : "text-amber-ink"
      }`}
    >
      {children}
    </p>
  );
}

/** Page title block for the signed-in spaces. */
export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h1 className={`${eyebrow ? "mt-2 " : ""}font-display text-3xl font-extrabold leading-tight tracking-tight text-heading sm:text-4xl`}>
        {title}
      </h1>
      {children && <div className="mt-2 max-w-2xl text-muted">{children}</div>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center gap-3 text-muted" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-blue" />
      <span>{label ?? t("common.loading")}</span>
    </div>
  );
}

export function Alert({
  kind,
  children,
}: {
  kind: "error" | "success" | "info";
  children: ReactNode;
}) {
  const styles = {
    error: "border-danger bg-danger-bg text-danger",
    success: "border-success bg-success-bg text-success",
    info: "border-amber bg-warning-bg text-ink",
  } as const;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      tabIndex={kind === "error" ? -1 : undefined}
      className={`rounded-lg border-l-4 px-4 py-3 text-sm leading-relaxed ${styles[kind]}`}
    >
      {children}
    </div>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function Field({ id, label, error, hint, ...input }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className="min-h-11 w-full rounded-lg border border-line bg-cloud px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 transition focus:border-blue aria-[invalid=true]:border-danger"
        {...input}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: AgencyStatus }) {
  const { lang } = useLanguage();
  const dot: Record<AgencyStatus, string> = {
    approved: "bg-success",
    pending: "bg-amber",
    suspended: "bg-danger",
  };
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink">
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot[status]}`} />
      {agencyStatusLabel(status, lang)}
    </span>
  );
}

/** A figure in a card with an amber top rule. */
export function StatCard({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="rounded-2xl border border-line border-t-4 border-t-amber bg-surface p-5 shadow-sm">
      <p className="text-[0.72rem] font-bold uppercase tracking-[0.16em] text-muted">
        {label}
      </p>
      <p className="mt-1 font-display text-4xl font-extrabold tracking-tight text-heading">
        {value}
      </p>
    </div>
  );
}

/** Shared text-input styling (catalogue search reuses it). */
export const inputClass =
  "min-h-11 w-full rounded-lg border border-line bg-cloud px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 transition focus:border-blue aria-[invalid=true]:border-danger";

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  children: ReactNode;
}

export function SelectField({ id, label, children, ...select }: SelectFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
      </label>
      <select id={id} className={inputClass} {...select}>
        {children}
      </select>
    </div>
  );
}
