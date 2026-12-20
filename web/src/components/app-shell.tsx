"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarClock,
  CheckSquare,
  HeartHandshake,
  Home,
  Landmark,
  ListOrdered,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  Settings,
  ShieldAlert,
  Split,
  Target,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge, Button, cn } from "@/components/ui/primitives";
import { formatDateTimeIN } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";

interface NavGroup {
  label: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Core Ledger",
    items: [
      { href: "/", label: "Dashboard", icon: Home },
      { href: "/accounts", label: "Accounts", icon: Landmark },
      { href: "/transactions", label: "Transactions", icon: ListOrdered },
    ],
  },
  {
    label: "People & Splits",
    items: [
      { href: "/shared-expenses", label: "Shared Expenses", icon: Split },
      { href: "/friends", label: "Friends & Dues", icon: Users },
      { href: "/family", label: "Family Funding", icon: HeartHandshake },
    ],
  },
  {
    label: "Planning & Insights",
    items: [
      { href: "/budgets", label: "Budgets", icon: PiggyBank },
      { href: "/recurring", label: "Recurring", icon: CalendarClock },
      { href: "/goals", label: "Financial Goals", icon: Target },
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Controls",
    items: [
      { href: "/reconciliation", label: "Reconciliation", icon: CheckSquare },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const MOBILE_BOTTOM_NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/transactions", label: "Ledger", icon: ListOrdered },
  { href: "/friends", label: "Friends", icon: Users },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
];

export function AppShell({
  children,
  title,
  subtitle,
  isReadOnly = false,
  isOffline = false,
  cachedAt = null,
  pendingSmsCount = 0,
  actions,
}: {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  isReadOnly?: boolean;
  isOffline?: boolean;
  cachedAt?: string | null;
  pendingSmsCount?: number;
  actions?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
  }

  function isActive(href: string) {
    return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
  }

  function renderNavContent(onNavigate?: () => void) {
    return (
      <div className="flex flex-1 flex-col overflow-y-auto">
        {!isReadOnly && (
          <div className="mb-4">
            <Link href="/transactions/new" onClick={onNavigate}>
              <Button className="w-full justify-center">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Record Transaction
              </Button>
            </Link>
          </div>
        )}

        <nav aria-label="Primary Navigation" className="flex-1 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="mb-1.5 px-2.5 text-[11px] font-medium tracking-wide text-[var(--ink-muted)]">
                {group.label}
              </div>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group relative flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                          active
                            ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                            : "text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                        )}
                      >
                        {active && (
                          <span
                            className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-[var(--brand)]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        {item.href === "/reconciliation" && pendingSmsCount > 0 && (
                          <Badge tone="amber">{pendingSmsCount}</Badge>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="mt-5 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-[var(--ink-muted)]">Appearance</span>
            <ThemeToggle />
          </div>
          <Button
            variant="ghost"
            className="w-full justify-start text-[var(--ink-secondary)] hover:text-[var(--negative)]"
            onClick={handleSignOut}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--brand)] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] cursor-pointer"
            aria-label="Open navigation drawer"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <Link href="/" className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[var(--brand)] text-[11px] font-bold text-white">
              FT
            </span>
            <span className="text-sm font-semibold tracking-tight">Finance Tracker</span>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          {isReadOnly && <Badge tone="amber">Read-Only</Badge>}
          {isOffline && <Badge tone="rose">Offline</Badge>}
          <ThemeToggle />
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation Menu">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--border)] bg-[var(--surface)] p-4 overscroll-contain">
            <div className="mb-4 flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--brand)] text-xs font-bold text-white">
                  FT
                </span>
                <div>
                  <div className="text-sm font-semibold">Finance Tracker</div>
                  <div className="font-mono-num text-[11px] text-[var(--ink-muted)]">v2.0 · INR</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation drawer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {renderNavContent(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px] overflow-x-hidden">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] px-3.5 py-4 lg:flex">
          <div className="mb-5 flex items-center justify-between px-1.5">
            <Link href="/" className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded-lg">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand)] text-xs font-bold tracking-tight text-white">
                FT
              </span>
              <div>
                <div className="text-sm font-semibold leading-tight tracking-tight">Finance Tracker</div>
                <div className="font-mono-num text-[11px] text-[var(--ink-muted)]">v2.0 · Ledger</div>
              </div>
            </Link>
          </div>
          {renderNavContent()}
        </aside>

        {/* Main Workspace */}
        <main
          id="main-content"
          className="min-w-0 flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7"
        >
          {isReadOnly && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs text-[var(--warning)]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <span className="font-semibold">Mobile PWA Read-Only Mode:</span> Balances, dues, and analytics are live. Write operations are restricted at both API and PostgreSQL layers to desktop web or the native Android companion.
              </div>
            </div>
          )}

          {isOffline && (
            <div
              role="status"
              className="mb-4 flex items-center gap-2.5 rounded-lg border border-[var(--negative)]/30 bg-[var(--negative-soft)] px-3.5 py-2.5 text-xs text-[var(--negative)]"
            >
              <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Offline snapshot active{cachedAt ? ` (synced ${formatDateTimeIN(cachedAt)} IST)` : ""}.
              </span>
            </div>
          )}

          <header className="mb-6 flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)] sm:text-2xl text-balance">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 text-xs text-[var(--ink-muted)] sm:text-sm">{subtitle}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {cachedAt && !isOffline && (
                <span className="font-mono-num text-[11px] text-[var(--ink-muted)] mr-1">
                  Synced {formatDateTimeIN(cachedAt)}
                </span>
              )}
              {actions}
            </div>
          </header>

          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Quick Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-[var(--border)] bg-[var(--surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {MOBILE_BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                active ? "text-[var(--brand)]" : "text-[var(--ink-muted)]"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[var(--ink-muted)] cursor-pointer"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
