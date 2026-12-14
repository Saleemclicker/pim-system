import clsx from "clsx";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Children, cloneElement, isValidElement, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from "react";
import type { SyncStatus } from "@pim/core";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {/* Fluid type: scales with the viewport but stays within 1.375–1.75rem (zoom-safe). */}
        <h1 className="text-[clamp(1.375rem,1.1rem+1vw,1.75rem)] font-semibold tracking-tight text-fg">{title}</h1>
        {subtitle && <p className="mt-1 max-w-prose text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={clsx("rounded-xl border border-line bg-surface shadow-sm", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
          {title && <h2 className="text-sm font-semibold text-fg">{title}</h2>}
          {actions}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost";
const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white shadow-sm hover:bg-brand-700 hover:shadow-md",
  secondary: "border border-line-strong bg-surface text-fg-2 shadow-xs hover:bg-surface-2 hover:shadow-sm",
  danger: "border border-danger-line bg-surface text-danger hover:bg-danger-soft",
  ghost: "text-fg-3 hover:bg-surface-3 hover:text-fg",
};
/**
 * Every state looks different: hover (colour/shadow), press (scale), keyboard focus (global
 * :focus-visible outline). Motion is dropped for users who prefer reduced motion.
 */
export const buttonClass = (variant: Variant = "primary", className?: string) =>
  clsx(
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium",
    "transition-[background-color,box-shadow,color,scale] duration-150 ease-out active:scale-[0.97]",
    "motion-reduce:transition-none motion-reduce:active:scale-100",
    "disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
    variants[variant],
    className,
  );

export function Button({ variant = "primary", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={buttonClass(variant, className)} {...props} />;
}

/**
 * Label + control + hint/error. Server-side errors are linked to the control with
 * aria-invalid/aria-describedby; `invalidMessage` is shown only once the user has interacted
 * with a native-validated control (:user-invalid), never on page load.
 */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  invalidMessage,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  error?: string;
  invalidMessage?: string;
  children: ReactNode;
  className?: string;
}) {
  const errorId = `${htmlFor}-error`;
  const invalidId = `${htmlFor}-invalid`;
  const only = Children.only(children);
  const control = isValidElement(only)
    ? cloneElement(only as ReactElement<Record<string, unknown>>, {
        ...(error ? { "aria-invalid": true, "aria-describedby": errorId } : {}),
        ...(invalidMessage && !error ? { "data-error": invalidId } : {}),
      })
    : only;
  return (
    <div className={clsx("field space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block font-medium text-fg-2">
        {label}
      </label>
      {control}
      {hint && !error && <p className="field-hint text-xs text-fg-muted">{hint}</p>}
      {invalidMessage && !error && (
        <p id={invalidId} className="user-invalid-msg items-center gap-1 text-xs font-medium text-danger">
          <AlertCircle aria-hidden className="size-3.5 shrink-0" />
          {invalidMessage}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-center gap-1 text-xs font-medium text-danger">
          <AlertCircle aria-hidden className="size-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

const syncStyles: Record<SyncStatus, { label: string; className: string; dot: string }> = {
  synced: { label: "Synced", className: "bg-success-soft text-success ring-success-line", dot: "bg-emerald-500" },
  pending: { label: "Pending", className: "bg-warning-soft text-warning ring-warning-line", dot: "bg-amber-500" },
  error: { label: "Error", className: "bg-danger-soft text-danger ring-danger-line", dot: "bg-red-500" },
  never: { label: "Not synced", className: "bg-surface-3 text-fg-3 ring-line", dot: "bg-slate-400" },
};

export function SyncBadge({ status, title }: { status: string; title?: string | null }) {
  const s = syncStyles[(status as SyncStatus) in syncStyles ? (status as SyncStatus) : "never"];
  return (
    <span
      data-badge
      title={title ?? undefined}
      className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", s.className)}
    >
      <span aria-hidden className={clsx("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

export function Pill({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "brand" | "violet" | "sky" }) {
  const tones = {
    slate: "bg-surface-3 text-fg-2",
    brand: "bg-brand-soft text-brand-fg",
    violet: "bg-violet-soft text-violet",
    sky: "bg-info-soft text-info",
  };
  return (
    <span data-badge className={clsx("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium", tones[tone])}>
      {children}
    </span>
  );
}

export function TypePill({ type }: { type: string }) {
  return <Pill tone={type === "variable" ? "violet" : type === "grouped" ? "sky" : "slate"}>{type}</Pill>;
}

export function CompletenessBar({ score }: { score: number }) {
  const color = score === 100 ? "bg-emerald-500" : score >= 60 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-4" aria-hidden>
        <div className={clsx("h-full rounded-full", color)} style={{ width: `${score}%` }} />
      </div>
      <span className="text-xs tabular-nums text-fg-3">{score}%</span>
    </div>
  );
}

/** Result banner: icon + text, so success/failure is never conveyed by colour alone. */
export function Flash({ message, tone = "success" }: { message?: string | null; tone?: "success" | "error" }) {
  if (!message) return null;
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return (
    <p
      role={tone === "success" ? "status" : "alert"}
      className={clsx(
        "mb-6 flex items-start gap-2 rounded-lg border px-4 py-3 text-sm",
        tone === "success" ? "border-success-line bg-success-soft text-success" : "border-danger-line bg-danger-soft text-danger",
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line-strong p-8 text-center text-sm text-fg-muted">{children}</div>;
}

/** Horizontally scrollable table wrapper that keyboard users can focus and scroll. */
export function TableRegion({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className={clsx("overflow-x-auto", className)}>
      {children}
    </div>
  );
}
