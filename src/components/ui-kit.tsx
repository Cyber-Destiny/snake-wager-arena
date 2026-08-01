// Shared presentation primitives. Every screen composes these so spacing,
// radii, and press feedback stay identical across the app.

import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/** Screen title row with an optional back affordance. */
export function PageHeader({
  title,
  subtitle,
  backTo,
  right,
}: {
  title: string;
  subtitle?: ReactNode;
  backTo?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-start gap-3">
      {backTo && (
        <Link
          to={backTo}
          aria-label="Back"
          className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full border border-border bg-muted/30"
        >
          <ArrowLeft className="size-4" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-display text-2xl font-black leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

/** Standard surface. `glow` adds the gradient hairline used on hero cards. */
export function Panel({
  children,
  className = "",
  glow = false,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  glow?: boolean;
  as?: "div" | "section";
}) {
  return (
    <Tag
      className={`rounded-2xl border bg-card/50 ${
        glow ? "edge-glow border-primary/25" : "border-border"
      } ${className}`}
    >
      {children}
    </Tag>
  );
}

export function StatTile({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  tone?: "default" | "primary" | "naira" | "danger";
}) {
  const toneCls =
    tone === "primary"
      ? "text-primary"
      : tone === "naira"
        ? "text-naira"
        : tone === "danger"
          ? "text-danger"
          : "text-foreground";
  return (
    <div className="rounded-2xl border border-border bg-card/50 p-4">
      <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`text-display mt-1.5 text-xl font-black tabular-nums ${toneCls}`}>{value}</p>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border px-6 py-12 text-center">
      {icon && <div className="mb-3 flex justify-center text-muted-foreground/60">{icon}</div>}
      <p className="text-display font-bold">{title}</p>
      {body && <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

type BtnProps = ComponentProps<"button"> & { variant?: "primary" | "ghost" | "danger"; full?: boolean };

/** 48px min height everywhere — comfortable one-handed thumb target. */
export function Btn({ variant = "primary", full = false, className = "", ...rest }: BtnProps) {
  const base =
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold uppercase tracking-wider";
  const variants = {
    primary: "bg-primary text-primary-foreground shadow-glow-primary",
    ghost: "border border-border bg-muted/30 text-foreground",
    danger: "bg-danger text-white",
  } as const;
  return <button className={`${base} ${variants[variant]} ${full ? "w-full" : ""} ${className}`} {...rest} />;
}

/** Labelled form row. Errors are announced, not just coloured. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</span>
      <div className="mt-2">{children}</div>
      {error ? (
        <span role="alert" className="mt-1.5 block text-xs text-danger">
          {error}
        </span>
      ) : (
        hint && <span className="mt-1.5 block text-xs text-muted-foreground">{hint}</span>
      )}
    </label>
  );
}

export function Badge({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "primary" | "secondary" | "danger" | "naira";
}) {
  const tones = {
    muted: "bg-muted text-muted-foreground",
    primary: "bg-primary/15 text-primary",
    secondary: "bg-secondary/15 text-secondary",
    danger: "bg-danger/15 text-danger",
    naira: "bg-naira/15 text-naira",
  } as const;
  return (
    <span className={`rounded-md px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest ${tones[tone]}`}>
      {children}
    </span>
  );
}

/** Full-width row skeleton used while queries settle. */
export function RowSkeleton({ count = 3, height = 72 }: { count?: number; height?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-2xl border border-border bg-muted/10"
          style={{ height }}
        />
      ))}
    </div>
  );
}
