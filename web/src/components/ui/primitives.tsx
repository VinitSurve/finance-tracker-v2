import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Panel({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--border)] bg-[var(--surface)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  action,
  description,
}: {
  title: string;
  action?: React.ReactNode;
  description?: string;
}) {
  return (
    <div className="mb-3.5 flex items-baseline justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold tracking-tight text-[var(--ink)]">{title}</h2>
        {description && (
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}) {
  const variants = {
    primary:
      "bg-[var(--brand)] text-white hover:bg-[var(--brand-hover)] border border-transparent",
    secondary:
      "bg-[var(--surface-subtle)] text-[var(--ink)] hover:bg-[var(--border)] border border-transparent",
    outline:
      "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-hover)]",
    danger:
      "bg-[var(--negative)] text-white hover:opacity-90 border border-transparent",
    ghost:
      "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] border border-transparent",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs rounded-lg",
    md: "h-9 px-3.5 text-sm rounded-lg",
    lg: "h-10 px-4 text-sm rounded-lg",
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors focus-visible:border-[var(--brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/25 disabled:opacity-60",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors focus-visible:border-[var(--brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/25 disabled:opacity-60",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Badge({
  className,
  tone = "neutral",
  children,
}: {
  className?: string;
  tone?: "neutral" | "teal" | "amber" | "rose" | "blue" | "emerald";
  children: React.ReactNode;
}) {
  const tones = {
    neutral: "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border)]",
    teal: "bg-[var(--brand-soft)] text-[var(--brand)] border-transparent",
    emerald: "bg-[var(--positive-soft)] text-[var(--positive)] border-transparent",
    amber: "bg-[var(--warning-soft)] text-[var(--warning)] border-transparent",
    rose: "bg-[var(--negative-soft)] text-[var(--negative)] border-transparent",
    blue: "bg-[var(--transfer-soft)] text-[var(--transfer)] border-transparent",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
