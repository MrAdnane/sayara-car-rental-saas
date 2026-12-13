import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { agencyStatusLabel } from "../lib/roles";
import type { AgencyStatus } from "../lib/types";

/*
 * Shared UI for Sayara. Flat colour, hairline borders, small radii.
 * Buttons are plain rectangles with a slight corner — deliberately
 * not pills, not gradients, not floating cards.
 */
export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[4px] bg-green px-5 py-2.5 text-[0.95rem] font-semibold text-paper transition-colors hover:bg-green-deep disabled:cursor-not-allowed disabled:opacity-55";
export const btnSecondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[4px] border border-green/40 bg-transparent px-5 py-2.5 text-[0.95rem] font-semibold text-green transition-colors hover:border-green hover:bg-paper-deep disabled:cursor-not-allowed disabled:opacity-55";
export const btnQuiet =
  "inline-flex min-h-11 items-center justify-center px-3 py-2 text-[0.95rem] font-medium text-ink underline decoration-line decoration-2 underline-offset-4 transition-colors hover:decoration-sand disabled:cursor-not-allowed disabled:opacity-55";
export const btnDanger =
  "inline-flex min-h-11 items-center justify-center rounded-[4px] border border-danger/50 bg-transparent px-4 py-2 text-sm font-semibold text-danger transition-colors hover:bg-danger-bg disabled:cursor-not-allowed disabled:opacity-55";
export const btnSmallPrimary =
  "inline-flex min-h-10 items-center justify-center rounded-[4px] bg-green px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-green-deep disabled:cursor-not-allowed disabled:opacity-55";

/** Uppercase micro-label, used sparingly above headlines. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-sand-ink">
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
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="border-b border-line pb-6">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight text-green-deep sm:text-4xl">
        {title}
      </h1>
      {children && <div className="mt-2 max-w-2xl text-muted">{children}</div>}
    </div>
  );
}

export function Spinner({ label = "Chargement…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-muted" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-green" />
      <span>{label}</span>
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
    success: "border-green bg-success-bg text-green-deep",
    info: "border-sand bg-warning-bg text-ink",
  } as const;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`border-l-[3px] px-4 py-3 text-sm leading-relaxed ${styles[kind]}`}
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
        className="min-h-11 w-full rounded-[4px] border border-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 transition-colors focus:border-green aria-[invalid=true]:border-danger"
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
  const dot: Record<AgencyStatus, string> = {
    approved: "bg-green",
    pending: "bg-sand",
    suspended: "bg-danger",
  };
  return (
    <span className="inline-flex items-center gap-1.5 border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink">
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot[status]}`} />
      {agencyStatusLabel(status)}
    </span>
  );
}

/**
 * Honest "not built yet" block. An editorial row with a hairline,
 * not a dashed placeholder card.
 */
export function ComingSoonCard({
  title,
  phase,
  children,
}: {
  title: string;
  phase: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t-2 border-green/70 pt-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-display text-lg font-semibold text-green-deep">{title}</h2>
        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-sand-ink">
          {phase}
        </span>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{children}</p>
    </section>
  );
}

/** A figure with a hairline above it. No box, no shadow. */
export function StatCard({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="border-t border-line pt-3">
      <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-muted">
        {label}
      </p>
      <p className="mt-1 font-display text-4xl font-semibold tracking-tight text-green-deep">
        {value}
      </p>
    </div>
  );
}

/** Shared text-input styling (catalogue search reuses it). */
export const inputClass =
  "min-h-11 w-full rounded-[4px] border border-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 transition-colors focus:border-green aria-[invalid=true]:border-danger";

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
