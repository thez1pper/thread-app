import type { PeriodResult } from "@thread/core";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type FocusEvent, type HTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Link, NavLink, type LinkProps, type NavLinkProps } from "react-router";

/*
 * The one component library (D72). Features compose these and never write raw `btn`, `badge`, `<button>`
 * or row classes themselves – the QA report proves it with grep.
 */

// ---- Shared layout and fields ---------------------------------------------------------------------

/** Token-backed horizontal action row; wraps without forcing children outside narrow cards. */
export function FlexRow({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={["row", className].filter(Boolean).join(" ")} {...rest} />;
}

/** Semantic field wrappers preserve native input behavior while centralizing the token class. */
export function InputField({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={["input", className].filter(Boolean).join(" ")} {...rest} />;
}
export function SelectField({ className = "", ...rest }: InputHTMLAttributes<HTMLSelectElement>) {
  return <select className={["select", className].filter(Boolean).join(" ")} {...rest} />;
}
export function TextAreaField({ className = "", ...rest }: InputHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={["textarea", className].filter(Boolean).join(" ")} {...rest} />;
}

// ---- Buttons ---------------------------------------------------------------------------------------

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "dense" | "icon";

const VARIANT_CLASS: Record<ButtonVariant, string> = { primary: "btn-primary", secondary: "", ghost: "btn-ghost", danger: "btn-danger" };
const SIZE_CLASS: Record<ButtonSize, string> = { md: "", dense: "btn-dense", icon: "btn-icon" };

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", block = false, extra = ""): string {
  return ["btn", VARIANT_CLASS[variant], SIZE_CLASS[size], block ? "btn-block" : "", extra].filter(Boolean).join(" ");
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  disabled?: boolean;
  /** Why the button cannot be used right now. Shown under the button; a disabled primary without a reason is a bug. */
  disabledReason?: string | null;
};

export function Button({ variant = "secondary", size = "md", block, className = "", type = "button", disabled, disabledReason, ...rest }: ButtonProps) {
  const reasonId = useId();
  const effectiveReason = disabledReason || (variant === "primary" && disabled ? "Please wait while this action completes." : null);
  const isDisabled = Boolean(disabled) || Boolean(effectiveReason);
  const button = <button type={type} className={buttonClass(variant, size, block, className)} disabled={isDisabled} aria-describedby={effectiveReason ? reasonId : rest["aria-describedby"]} {...rest} />;
  if (!effectiveReason) return button;
  return (
    <span className="btn-wrap">
      {button}
      <span className="btn-reason" id={reasonId}>
        {disabledReason}
      </span>
    </span>
  );
}

/** A router link that looks and measures like a button. */
export function ButtonLink({ variant = "secondary", size = "md", block, className = "", ...rest }: LinkProps & { variant?: ButtonVariant; size?: ButtonSize; block?: boolean }) {
  return <Link className={buttonClass(variant, size, block, className)} {...rest} />;
}

/** Action bar of a form: stacked and full width in narrow containers, right-aligned in wide ones. */
export function Actions({ children, align = "end", className = "" }: { children: ReactNode; align?: "end" | "start" | "center"; className?: string }) {
  return <div className={`actions${align === "start" ? " start" : align === "center" ? " center" : ""}${className ? ` ${className}` : ""}`}>{children}</div>;
}

/** A 44px tap area around a checkbox; the label text lives in the row body. */
export function Checkbox({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="check-cell">
      <input type="checkbox" className={`check-box${className ? ` ${className}` : ""}`} {...rest} />
    </label>
  );
}

/** A tappable glass tile (week strip days and similar pickers). */
export function Tile({ pressed, className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pressed?: boolean }) {
  return (
    <button type="button" className={`glass tile${className ? ` ${className}` : ""}`} aria-pressed={pressed} {...rest}>
      {children}
    </button>
  );
}

// ---- Segmented control ------------------------------------------------------------------------------

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
}

/**
 * Equal segments across the full container width, one of them filled. Arrow keys move the selection
 * (roving tabindex), so it behaves like a radio group for the keyboard as well.
 */
export function SegmentedControl<T extends string>({ value, options, onChange, label, dense = false, className = "" }: { value: T; options: SegmentOption<T>[]; onChange: (value: T) => void; label: string; dense?: boolean; className?: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "Home" ? -index : e.key === "End" ? options.length - 1 - index : 0;
    if (delta === 0) return;
    e.preventDefault();
    const next = (index + delta + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };
  return (
    <div className={`segmented${dense ? " dense" : ""}${className ? ` ${className}` : ""}`} role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---- Surfaces -------------------------------------------------------------------------------------

export type CardLevel = "hero" | "default" | "quiet";

/** Three levels: hero = the one surface that asks for action, default = a record, quiet = reference. */
export function Card({ level = "default", className = "", ...rest }: HTMLAttributes<HTMLDivElement> & { level?: CardLevel }) {
  const levelClass = level === "hero" ? "card-hero" : level === "quiet" ? "card-quiet" : "";
  return <div className={["glass card", levelClass, className].filter(Boolean).join(" ")} {...rest} />;
}

/** A whole card as a link (list entries that open a detail page). */
export function CardLink({ className = "", ...rest }: LinkProps) {
  return <Link className={["glass card card-link", className].filter(Boolean).join(" ")} {...rest} />;
}

/** A navigation entry rendered as a row tile (note list); marks the current one. */
export function NavTile({ className = "", ...rest }: NavLinkProps) {
  return <NavLink className={["glass note-item", className].filter(Boolean).join(" ")} {...rest} />;
}

export type RowKind = "action" | "record" | "history";

/** One row of a list: leading mark, body, trailing actions. Families share rhythm and dividers. */
export function Row({ kind = "action", as: Tag = "div", leading, trailing, children, className = "", ...rest }: HTMLAttributes<HTMLElement> & { kind?: RowKind; as?: "div" | "li"; leading?: ReactNode; trailing?: ReactNode }) {
  return (
    <Tag className={["row-item", `row-${kind}`, className].filter(Boolean).join(" ")} {...rest}>
      {leading !== undefined && leading !== null ? <div className="row-lead">{leading}</div> : null}
      <div className="row-body">{children}</div>
      {trailing !== undefined && trailing !== null ? <div className="row-trail">{trailing}</div> : null}
    </Tag>
  );
}

export function Stat({ value, label, tone }: { value: number | string; label: string; tone?: PeriodResult["state"] }) {
  return (
    <div className="glass stat">
      <b className={tone ? `state-${tone}` : undefined}>{value}</b>
      <small>{label}</small>
    </div>
  );
}

// ---- Badges, pills, chips -----------------------------------------------------------------------------

export type BadgeTone = "neutral" | "private" | "warn" | "danger" | "active" | "met";

/** Attribute badges (kind, private, archived, overdue). Period states use StatePill. */
export function Badge({ tone = "neutral", children, title }: { tone?: BadgeTone; children: ReactNode; title?: string }) {
  return (
    <span className={`badge${tone !== "neutral" ? ` badge-${tone}` : ""}`} title={title}>
      {children}
    </span>
  );
}

export type PillState = PeriodResult["state"] | "paused" | "upcoming";

const PILL_GLYPH: Record<PillState, string> = { met: "✓", met_full: "✓", missed: "✕", not_logged: "–", pending: "○", paused: "‖", upcoming: "›" };

/** The one badge for period states: colour, glyph and text together, never colour alone. */
export function StatePill({ state, children, title }: { state: PillState | null; children: ReactNode; title?: string }) {
  return (
    <span className={`badge${state ? ` pill-${state} state-badge-${state}` : ""}`} title={title}>
      {state ? (
        <span aria-hidden="true" className="pill-glyph">
          {PILL_GLYPH[state]}
        </span>
      ) : null}
      {children}
    </span>
  );
}

export type ChipTone = "neutral" | "ok" | "bad" | "active";

/** Quick value or status pill; with onClick it is a real button, with `to` a link. */
export function Chip({ tone = "neutral", quiet = false, onClick, to, disabled, children, className = "", ...rest }: { tone?: ChipTone; quiet?: boolean; onClick?: () => void; to?: string; disabled?: boolean; children: ReactNode; className?: string } & Omit<HTMLAttributes<HTMLElement>, "onClick">) {
  const cls = ["chip", tone !== "neutral" ? `chip-${tone}` : "", quiet ? "chip-quiet" : "", className].filter(Boolean).join(" ");
  if (to) {
    return (
      <Link to={to} className={cls} {...(rest as Omit<LinkProps, "to" | "className">)}>
        {children}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} disabled={disabled} {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}>
        {children}
      </button>
    );
  }
  return (
    <span className={cls} {...rest}>
      {children}
    </span>
  );
}

/** A checkbox choice rendered as a card (presets that can be combined). */
export function ChoiceCheck({ checked, onChange, children, className = "" }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; className?: string }) {
  return (
    <label className={["glass choice choice-check", checked ? "selected" : "", className].filter(Boolean).join(" ")}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** A large tappable choice (kind, template, preset). `compact` is the small template variant. */
export function ChoiceCard({ onClick, selected = false, compact = false, className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; compact?: boolean }) {
  return (
    <button type="button" className={["glass", compact ? "template" : "choice", selected ? "selected" : "", className].filter(Boolean).join(" ")} aria-pressed={rest["aria-pressed"] ?? (selected ? true : undefined)} onClick={onClick} {...rest}>
      {children}
    </button>
  );
}

// ---- Disclosure, overflow menu ------------------------------------------------------------------------

export function Disclosure({ summary, compact = false, open, className = "", children, ...rest }: HTMLAttributes<HTMLDetailsElement> & { summary: ReactNode; compact?: boolean; open?: boolean }) {
  return (
    <details className={["disclosure", compact ? "compact" : "", className].filter(Boolean).join(" ")} open={open} {...rest}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}

/**
 * Per-row overflow menu (D64): rare actions (edit, delete, archive, rename) live behind one "⋯" so a row
 * shows only what it is for. Closes after any action, on Escape and when focus leaves it.
 */
export function OverflowMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <MenuBase className="overflow rowmenu">
      <summary className="btn btn-ghost btn-icon" aria-label={label} title={label}>
        ⋯
      </summary>
      <div className="overflow-pop">{children}</div>
    </MenuBase>
  );
}

/** A labelled menu ("Turn into…"): one visible button, a short list of actions underneath. Same behaviour as OverflowMenu. */
export function Menu({ label, size = "dense", children, ...rest }: { label: string; size?: "md" | "dense"; children: ReactNode } & Omit<HTMLAttributes<HTMLDetailsElement>, "children">) {
  return (
    <MenuBase className="overflow menu" {...rest}>
      <summary className={buttonClass("secondary", size)}>
        {label} <span aria-hidden="true">▾</span>
      </summary>
      <div className="overflow-pop">{children}</div>
    </MenuBase>
  );
}

function MenuBase({ className, children, ...rest }: { className: string; children: ReactNode } & Omit<HTMLAttributes<HTMLDetailsElement>, "children">) {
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
    <details ref={ref} className={className} onClick={onClick} onKeyDown={onKeyDown} onBlur={onBlur} {...rest}>
      {children}
    </details>
  );
}

// ---- Empty state, banner, field, page head ------------------------------------------------------------

export interface EmptyAction {
  label: string;
  to?: string;
  onClick?: () => void;
}

/** Title, one sentence, exactly one action. Pass `actionVariant="secondary"` where another control on the page is the primary one. */
export function EmptyState({ title, children, action, actionVariant = "primary" }: { title: string; children?: ReactNode; action?: EmptyAction; actionVariant?: ButtonVariant }) {
  return (
    <div className="glass empty">
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {action ? (
        action.to ? (
          <ButtonLink to={action.to} variant={actionVariant}>
            {action.label}
          </ButtonLink>
        ) : (
          <Button variant={actionVariant} onClick={action.onClick}>
            {action.label}
          </Button>
        )
      ) : null}
    </div>
  );
}

export function Banner({ tone, children, className = "" }: { tone: "warn" | "danger" | "info"; children: ReactNode; className?: string }) {
  return (
    <div className={`banner banner-${tone}${className ? ` ${className}` : ""}`} role={tone === "danger" ? "alert" : "status"}>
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
      {right ? <div className="page-actions">{right}</div> : null}
    </div>
  );
}

// ---- Toasts with undo -------------------------------------------------------------------------------

export interface ToastInput {
  message: string;
  /** Undo within the toast's lifetime; the toast closes when it resolves. */
  undo?: () => void | Promise<void>;
  undoLabel?: string;
  /** Milliseconds; defaults to 5 s. */
  duration?: number;
}

interface ToastItem extends ToastInput {
  id: number;
  busy: boolean;
}

interface ToastApi {
  show: (toast: ToastInput) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (toast: ToastInput) => {
      const id = ++counter.current;
      setItems((list) => [...list.slice(-2), { ...toast, id, busy: false }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), toast.duration ?? 5000),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);

  const runUndo = async (item: ToastItem) => {
    if (!item.undo) return;
    const timer = timers.current.get(item.id);
    if (timer) clearTimeout(timer);
    setItems((list) => list.map((t) => (t.id === item.id ? { ...t, busy: true } : t)));
    try {
      await item.undo();
    } finally {
      dismiss(item.id);
    }
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className="toast" data-testid="toast">
            <span>{item.message}</span>
            <span className="row">
              {item.undo ? (
                <Button size="dense" variant="primary" disabled={item.busy} onClick={() => void runUndo(item)}>
                  {item.undoLabel ?? "Undo"}
                </Button>
              ) : null}
              <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={() => dismiss(item.id)}>
                ×
              </Button>
            </span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

const noToast: ToastApi = { show: () => undefined, dismiss: () => undefined };

/** Outside a provider (unit tests of single components) toasts are silently dropped. */
export function useToast(): ToastApi {
  return useContext(ToastContext) ?? noToast;
}
