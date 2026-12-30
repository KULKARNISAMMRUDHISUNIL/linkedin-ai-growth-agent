import React, { useEffect, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover",
  secondary: "bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/10 dark:hover:bg-white/[0.16]",
  ghost:
    "text-[var(--text-secondary)] hover:bg-black/[0.05] hover:text-[var(--text-primary)] dark:hover:bg-white/10",
  danger: "bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-400",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-xs",
  lg: "px-5 py-2.5 text-sm",
};

/** Button styling for elements that cannot be a <button>, such as links and file-input labels. */
export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", className?: string) {
  return twMerge(
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-45",
    VARIANTS[variant],
    SIZES[size],
    className
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * Arrow keys move focus and Enter/Space selects. Selection deliberately does not follow focus,
 * because choosing a segment can replace text the user has edited.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  const groupRef = useRef<HTMLDivElement | null>(null);
  const selected = options.findIndex((o) => o.value === value);

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    const last = options.length - 1;
    let next: number;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = index === last ? 0 : index + 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = index === 0 ? last : index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else return;
    e.preventDefault();
    groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      className={twMerge("relative grid rounded-full bg-black/[0.06] p-1 dark:bg-white/10", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {selected >= 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-1 rounded-full bg-white shadow-sm transition-transform duration-300 ease-[var(--ease-apple)] dark:bg-[#636366]"
          style={{
            width: `calc((100% - 0.5rem) / ${options.length})`,
            transform: `translateX(${selected * 100}%)`,
          }}
        />
      )}
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={i === Math.max(selected, 0) ? 0 : -1}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => handleKeyDown(e, i)}
          className={`relative cursor-pointer truncate rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
            o.value === value
              ? "text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
}

/** Page title with an optional subtitle; children are the page-level actions. */
export function PageHeader({ title, subtitle, children }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">{subtitle}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

interface EmptyStateProps {
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ children, action, className }: EmptyStateProps) {
  return (
    <div
      className={twMerge(
        "surface-card flex flex-col items-center gap-4 px-6 py-14 text-center text-sm text-[var(--text-secondary)]",
        className
      )}
    >
      <div className="max-w-md">{children}</div>
      {action}
    </div>
  );
}

/** Result of an action: success is announced politely, errors immediately. */
export function Notice({ kind, children }: { kind: "ok" | "error"; children: React.ReactNode }) {
  return kind === "error" ? (
    <div role="alert" className="rounded-xl bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-400">
      {children}
    </div>
  ) : (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-400"
    >
      {children}
    </div>
  );
}

interface PopoverProps {
  trigger: React.ReactNode;
  triggerLabel?: string;
  triggerClassName?: string;
  disabled?: boolean;
  panelClassName?: string;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
}

/** Button that toggles a small floating panel. Closes on Escape or a click elsewhere. */
export function Popover({
  trigger,
  triggerLabel,
  triggerClassName,
  disabled,
  panelClassName,
  children,
}: PopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-label={triggerLabel}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={twMerge(
            "absolute z-30 rounded-2xl bg-[var(--bg-surface)] p-1.5 text-xs shadow-xl ring-1 ring-[var(--border-subtle)]",
            panelClassName
          )}
        >
          {typeof children === "function" ? children(close) : children}
        </div>
      )}
    </div>
  );
}
