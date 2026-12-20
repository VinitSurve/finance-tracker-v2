"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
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
  PlusCircle,
  Settings,
  ShieldAlert,
  Split,
  Target,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTimeIN } from "@/lib/money";
import { Badge, Button, cn } from "@/components/ui/primitives";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: Home },
  { href: "/accounts", label: "Accounts", icon: Landmark },
  { href: "/transactions", label: "Transactions", icon: ListOrdered },
  { href: "/transactions/new", label: "Add Transaction", icon: PlusCircle, writeOnly: true },
  { href: "/shared-expenses", label: "Shared Expenses", icon: Split },
  { href: "/friends", label: "Friends & Dues", icon: Users },
  { href: "/family", label: "Family Funding", icon: HeartHandshake },
  { href: "/budgets", label: "Budgets", icon: PiggyBank },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/goals", label: "Financial Goals", icon: Target },
  { href: "/recurring", label: "Recurring", icon: CalendarClock },
  { href: "/reconciliation", label: "Reconciliation", icon: CheckSquare },
  { href: "/settings", label: "Settings", icon: Settings },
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-semibold tracking-tight text-teal-700 dark:text-teal-400">
            Finance 2.0
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isReadOnly && <Badge tone="amber">Read-Only Mobile</Badge>}
          {isOffline && <Badge tone="rose">Offline</Badge>}
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-72 flex-col bg-white p-4 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-lg font-bold text-teal-700 dark:text-teal-400">
                Finance Tracker 2.0
              </span>
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto">
              {NAV_ITEMS.filter((item) => !(isReadOnly && item.writeOnly)).map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <Button variant="ghost" className="mt-4 justify-start text-rose-600" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </aside>
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white p-4 lg:flex dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-6 flex items-center gap-2.5 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <ArrowLeftRight className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight">Finance Tracker</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">v2.0 Ledger Engine</div>
            </div>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto pr-1">
            {NAV_ITEMS.filter((item) => !(isReadOnly && item.writeOnly)).map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.href === "/reconciliation" && pendingSmsCount > 0 && (
                    <Badge tone="amber">{pendingSmsCount}</Badge>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
            <Button variant="ghost" className="w-full justify-start text-slate-600 dark:text-slate-400" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {/* Status banners */}
          {isReadOnly && (
            <div className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <div>
                <strong>Mobile PWA Read-Only Mode:</strong> Viewing balances, dues, and analytics. Server and database policies restrict mobile web sessions from modifying financial records—use the Android Companion or Desktop Web to post transactions.
              </div>
            </div>
          )}

          {isOffline && (
            <div className="mb-4 flex items-center gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              <WifiOff className="h-5 w-5 shrink-0" />
              <div>
                Offline mode active. Showing last synced snapshot
                {cachedAt ? ` from ${formatDateTimeIN(cachedAt)}` : ""}.
              </div>
            </div>
          )}

          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
              {subtitle && (
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
              )}
              {cachedAt && !isOffline && (
                <p className="mt-0.5 text-xs text-slate-400">
                  Synced {formatDateTimeIN(cachedAt)} IST
                </p>
              )}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
