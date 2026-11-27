import type { PeriodResult } from "@thread/core";
import { useRef, type ButtonHTMLAttributes, type FocusEvent, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

export function Card({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`glass card ${className}`} {...rest} />;
}

/**
 * Button intents (D60/D62): primary (one per screen), secondary (outlined, the default), quiet (text only),
 * destructive, and accent – reserved for the reset entry point. The older names stay as aliases.
 */
type ButtonVariant = "default" | "secondary" | "primary" | "quiet" | "ghost" | "destructive" | "danger" | "accent";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: "",
  secondary: "",
  primary: "btn-primary",
  quiet: "btn-ghost",
  ghost: "btn-ghost",
  destructive: "btn-danger",
  danger: "btn-danger",
  accent: "btn-accent",
};

export function Button({
  variant = "default",
  size,
  block,
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm"; block?: boolean }) {
  const cls = ["btn", VARIANT_CLASS[variant], size === "sm" ? "btn-sm" : "", block ? "btn-block" : "", className].filter(Boolean).join(" ");
  return <button type={type} className={cls} {...rest} />;
}

export type BadgeTone = "neutral" | "build" | "reduce" | "quit" | "danger";

/** Kind and attribute badges. Period states use StateBadge so the five state colours have one source. */
export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`badge ${tone !== "neutral" ? `badge-${tone}` : ""}`}>{children}</span>;
}

/** The one badge for period states (met, met_full, missed, not_logged, pending); `null` renders a neutral badge. */
export function StateBadge({ state, children }: { state: PeriodResult["state"] | null; children: ReactNode }) {
  return <span className={`badge${state ? ` state-badge-${state}` : ""}`}>{children}</span>;
}

/**
 * Per-row overflow menu (D64): rare actions (edit, delete, archive, rename) live behind one "⋯" so a row
 * shows only what it is for. Closes after any action, on Escape and when focus leaves it.
 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute("open");
  const onClick = (e: MouseEvent<HTMLDetailsElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button") && !target.closest("summary")) close();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDetailsElement>) => {
    if (e.key === "Escape") close();
  };
  const onBlur = (e: FocusEvent<HTMLDetailsElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
  };
  return (
    <details ref={ref} className="rowmenu" onClick={onClick} onKeyDown={onKeyDown} onBlur={onBlur}>
      <summary className="btn btn-sm btn-ghost" aria-label={label} title={label}>
        ⋯
      </summary>
      <div className="rowmenu-pop">{children}</div>
    </details>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="glass empty">
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

export function Banner({ tone, children }: { tone: "warn" | "danger" | "info"; children: ReactNode }) {
  return (
    <div className={`banner banner-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub ? <div className="page-sub">{sub}</div> : null}
      </div>
      {right}
    </div>
  );
}
