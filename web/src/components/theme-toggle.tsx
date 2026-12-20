"use client";

import React, { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemePref = "system" | "light" | "dark";

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemePref>("system");

  useEffect(() => {
    const saved = (localStorage.getItem("ft_theme") as ThemePref | null) ?? "system";
    setTheme(saved);
    applyTheme(saved);
  }, []);

  function applyTheme(next: ThemePref) {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    if (next === "light") root.classList.add("light");
    else if (next === "dark") root.classList.add("dark");
  }

  function cycleTheme() {
    const order: ThemePref[] = ["system", "light", "dark"];
    const next = order[(order.indexOf(theme) + 1) % order.length]!;
    setTheme(next);
    localStorage.setItem("ft_theme", next);
    applyTheme(next);
  }

  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const label = theme === "light" ? "Light" : theme === "dark" ? "Dark" : "Auto";

  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label={`Theme: ${label}. Click to switch theme`}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] cursor-pointer"
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
