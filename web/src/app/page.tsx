"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  CalendarClock,
  Landmark,
  PiggyBank,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader } from "@/components/ui/primitives";
import { formatTxnTypeLabel, getTxnFlow } from "@/lib/format-labels";
import { formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

export default function DashboardPage() {
  const { data, loading, error, isOffline, cachedAt, refresh } = useFinanceData();
  const [insights, setInsights] = useState<string[] | null>(null);
  const [insightsSource, setInsightsSource] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  async function runInsights(customQuestion?: string) {
    setLoadingAi(true);
    try {
      const res = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(customQuestion ? { question: customQuestion } : {}),
      });
      const json = await res.json();
      setInsights(json.insights ?? []);
      setInsightsSource(json.source ?? null);
      if (customQuestion) setAiAnswer(json.answer ?? null);
    } catch {
      setInsights([
        "AI insights unavailable right now; deterministic ledger totals remain accurate.",
      ]);
    } finally {
      setLoadingAi(false);
    }
  }

  const acctMeta = (slug: string) => {
    if (slug === "bank") {
      return {
        icon: Landmark,
        subtitle: "Channel: Google Pay / UPI",
        accent: "text-[var(--brand)]",
      };
    }
    if (slug === "wallet") {
      return {
        icon: Wallet,
        subtitle: "Cash in hand",
        accent: "text-[var(--warning)]",
      };
    }
    return {
      icon: PiggyBank,
      subtitle: "Home cash savings",
      accent: "text-[var(--positive)]",
    };
  };

  const friendsWithDues = (data?.friends ?? [])
    .filter((f) => Number(f.outstanding) > 0)
    .sort((a, b) => Number(b.outstanding) - Number(a.outstanding));

  return (
    <AppShell
      title="Overview"
      subtitle="Personal ledger across Bank (Google Pay / UPI), Physical Wallet, and Piggy Bank"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
      actions={
        <>
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
          {!data?.isReadOnly && (
            <Link href="/transactions/new">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Record Entry
              </Button>
            </Link>
          )}
        </>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-4 py-3 text-xs text-[var(--warning)]"
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-5">
          <div className="h-44 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="h-64 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:col-span-2" />
            <div className="h-64 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
          </div>
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* 1. Unified Net Liquidity & 3-Account Ledger Strip */}
          <Panel className="overflow-hidden">
            <div className="grid divide-y divide-[var(--border)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              {/* Primary Balance Hero */}
              <div className="min-w-0 flex flex-col justify-between p-5 sm:p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      Combined Available Balance
                    </span>
                    <Badge tone="teal">INR · Asia/Kolkata</Badge>
                  </div>
                  <div className="mt-2 font-mono-num text-3xl font-semibold tracking-tight text-[var(--ink)] sm:text-4xl">
                    {formatINR(data.totals.combinedBalance)}
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                    Total liquid cash across Bank, Physical Wallet, and Piggy Bank. Savings rate this month:{" "}
                    <span className="font-mono-num font-semibold text-[var(--ink)]">
                      {data.totals.savingsRatePct}%
                    </span>
                  </p>
                </div>

                {/* Monthly Cashflow Quick Summary inside Hero */}
                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-4 lg:grid-cols-2">
                  <div>
                    <div className="text-[11px] text-[var(--ink-muted)]">Income (Month)</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[var(--positive)]">
                      {formatINR(data.totals.incomeThisMonth)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--ink-muted)]">Personal Spend</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[var(--negative)]">
                      {formatINR(data.totals.personalSpendingThisMonth)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--ink-muted)]">Family-Funded</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[var(--transfer)]">
                      {formatINR(data.totals.familyFundedSpendingThisMonth)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--ink-muted)]">Friends Owe You</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[var(--warning)]">
                      {formatINR(data.totals.outstandingReceivables)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Integrated 3-Account Breakdown (Bank -> Wallet -> Piggy Bank) */}
              <div className="min-w-0 divide-y divide-[var(--border)] lg:col-span-7">
                {data.accounts.map((acc) => {
                  const meta = acctMeta(acc.slug);
                  const Icon = meta.icon;
                  const totalNum = Math.max(1, Number(data.totals.combinedBalance));
                  const pct = Math.max(0, Math.min(100, Math.round((Number(acc.current_balance) / totalNum) * 100)));
                  return (
                    <Link
                      key={acc.id}
                      href="/accounts"
                      className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)]">
                          <Icon className={`h-4 w-4 ${meta.accent}`} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-[var(--ink)]">{acc.name}</span>
                            {acc.account_suffix && (
                              <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                                ••{acc.account_suffix}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--ink-muted)]">{meta.subtitle}</div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="font-mono-num text-base font-semibold text-[var(--ink)]">
                          {formatINR(acc.current_balance)}
                        </div>
                        <div className="mt-1 flex items-center justify-end gap-2">
                          <div className="h-1 w-16 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                            <div
                              className="h-full rounded-full bg-[var(--brand)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                            {pct}%
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </Panel>

          {/* 2. Actionable Attention Bar (Only shown when SMS or Reconciliation needs attention) */}
          {(data.pendingSmsCount > 0 || data.pendingReconciliationDate) && (
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-3 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5 sm:items-center">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)] sm:mt-0" aria-hidden="true" />
                <p className="text-xs text-[var(--ink-secondary)]">
                  {data.pendingSmsCount > 0 && (
                    <span className="font-semibold text-[var(--ink)]">
                      {data.pendingSmsCount} bank SMS awaiting classification.{" "}
                    </span>
                  )}
                  {data.pendingReconciliationDate && (
                    <span>
                      Daily 8:15 PM IST reconciliation is open for{" "}
                      <span className="font-medium text-[var(--ink)]">
                        {formatDateIN(data.pendingReconciliationDate)}
                      </span>
                      .
                    </span>
                  )}
                </p>
              </div>
              <Link href="/reconciliation" className="shrink-0">
                <Button size="sm" variant="outline">
                  Review & Reconcile
                </Button>
              </Link>
            </div>
          )}

          {/* 3. Asymmetric 2:1 Primary Workspace */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* LEFT 8 COLS: Spending Trends, Category Distribution & Recent Ledger */}
            <div className="min-w-0 space-y-6 lg:col-span-8">
              {/* Cashflow & Category Breakdown Panel */}
              <Panel className="p-5">
                <SectionHeader
                  title="Monthly Cashflow & Spending Mix"
                  description="Personal spending is isolated from family-funded purchases and friend receivables"
                  action={
                    <Link
                      href="/analytics"
                      className="text-xs font-medium text-[var(--brand)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded"
                    >
                      Analytics →
                    </Link>
                  }
                />

                <div className="grid gap-6 md:grid-cols-2">
                  {/* Monthly Comparison */}
                  <div>
                    <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[var(--positive)]" /> Income
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[var(--negative)]" /> Personal
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[var(--transfer)]" /> Family-Funded
                      </span>
                    </div>

                    {data.monthlyTrend.length === 0 ? (
                      <p className="py-6 text-xs text-[var(--ink-muted)]">No monthly movement yet.</p>
                    ) : (
                      <div className="space-y-3.5">
                        {data.monthlyTrend.map((m) => {
                          const maxVal = Math.max(
                            1,
                            ...data.monthlyTrend.flatMap((x) => [
                              Number(x.income),
                              Number(x.personalSpending),
                              Number(x.familyFundedSpending),
                            ])
                          );
                          const rows = [
                            { label: "In", val: Number(m.income), color: "bg-[var(--positive)]" },
                            { label: "Pers", val: Number(m.personalSpending), color: "bg-[var(--negative)]" },
                            { label: "Fam", val: Number(m.familyFundedSpending), color: "bg-[var(--transfer)]" },
                          ];
                          return (
                            <div key={m.month} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                              <div className="mb-2 flex items-center justify-between text-xs">
                                <span className="font-mono-num font-semibold text-[var(--ink)]">
                                  {m.month}
                                </span>
                                <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                                  Net {formatINR(Number(m.income) - Number(m.personalSpending))}
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                {rows.map((r) => (
                                  <div key={r.label} className="flex items-center gap-2 text-[11px]">
                                    <span className="w-8 text-[var(--ink-muted)]">{r.label}</span>
                                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                                      <div
                                        className={`h-full rounded-full ${r.color}`}
                                        style={{ width: `${Math.min(100, (r.val / maxVal) * 100)}%` }}
                                      />
                                    </div>
                                    <span className="w-24 text-right font-mono-num text-[var(--ink-secondary)]">
                                      {formatINR(r.val)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Category Distribution */}
                  <div>
                    <div className="mb-3 text-[11px] font-medium text-[var(--ink-muted)]">
                      This Month by Category
                    </div>
                    {data.categoryDistribution.length === 0 ? (
                      <p className="py-6 text-xs text-[var(--ink-muted)]">
                        No categorized outflow this month.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {data.categoryDistribution.slice(0, 5).map((cat) => {
                          const maxCat = Math.max(
                            1,
                            ...data.categoryDistribution.map((c) => Number(c.totalAmount))
                          );
                          const pPct = Math.round((Number(cat.personalAmount) / maxCat) * 100);
                          const fPct = Math.round((Number(cat.familyFundedAmount) / maxCat) * 100);
                          return (
                            <div key={cat.categoryId}>
                              <div className="flex items-baseline justify-between text-xs">
                                <span className="font-medium text-[var(--ink)]">{cat.name}</span>
                                <span className="font-mono-num font-medium text-[var(--ink)]">
                                  {formatINR(cat.totalAmount)}
                                </span>
                              </div>
                              <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                                {pPct > 0 && (
                                  <div
                                    className="h-full bg-[var(--negative)]"
                                    style={{ width: `${pPct}%` }}
                                  />
                                )}
                                {fPct > 0 && (
                                  <div
                                    className="h-full bg-[var(--transfer)]"
                                    style={{ width: `${fPct}%` }}
                                  />
                                )}
                              </div>
                              <div className="mt-1 flex gap-3 text-[11px] text-[var(--ink-muted)]">
                                <span>Personal {formatINR(cat.personalAmount)}</span>
                                {Number(cat.familyFundedAmount) > 0 && (
                                  <span>Family {formatINR(cat.familyFundedAmount)}</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </Panel>

              {/* Recent Ledger Activity */}
              <Panel className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--ink)]">Recent Ledger Activity</h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Balanced double-entry postings
                    </p>
                  </div>
                  <Link
                    href="/transactions"
                    className="text-xs font-medium text-[var(--brand)] hover:underline"
                  >
                    Full Ledger →
                  </Link>
                </div>

                {data.recentTransactions.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                    No transactions recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {data.recentTransactions.slice(0, 8).map((tx) => {
                      const meta = tx.metadata as { funding_role?: string } | null;
                      const flow = getTxnFlow(String(tx.txn_type), meta);
                      const typeLabel = formatTxnTypeLabel(String(tx.txn_type), meta);
                      const acctName = (tx.accounts as { name?: string } | null)?.name ?? "";
                      const catName = (tx.categories as { name?: string } | null)?.name ?? "";

                      const iconColor =
                        flow === "inflow"
                          ? "bg-[var(--positive-soft)] text-[var(--positive)]"
                          : flow === "transfer" || String(tx.txn_type) === "FUNDED_PURCHASE"
                            ? "bg-[var(--transfer-soft)] text-[var(--transfer)]"
                            : "bg-[var(--negative-soft)] text-[var(--negative)]";

                      return (
                        <div
                          key={String(tx.id)}
                          className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[var(--surface-hover)]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconColor}`}
                              aria-hidden="true"
                            >
                              {flow === "inflow" ? (
                                <ArrowDownLeft className="h-4 w-4" />
                              ) : flow === "transfer" ? (
                                <ArrowLeftRight className="h-4 w-4" />
                              ) : (
                                <ArrowUpRight className="h-4 w-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-[var(--ink)]">
                                {String(tx.description)}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--ink-muted)]">
                                <span>{formatDateIN(String(tx.effective_date))}</span>
                                <span>·</span>
                                <span>{typeLabel}</span>
                                {catName && (
                                  <>
                                    <span>·</span>
                                    <span>{catName}</span>
                                  </>
                                )}
                                {acctName && (
                                  <>
                                    <span>·</span>
                                    <span>{acctName}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <div
                              className={`font-mono-num text-sm font-semibold ${
                                flow === "inflow"
                                  ? "text-[var(--positive)]"
                                  : flow === "transfer"
                                    ? "text-[var(--transfer)]"
                                    : "text-[var(--ink)]"
                              }`}
                            >
                              {flow === "inflow" ? "+" : flow === "outflow" ? "-" : ""}
                              {formatINR(String(tx.amount))}
                            </div>
                            {tx.status === "REVERSED" && <Badge tone="rose">Reversed</Badge>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>

            {/* RIGHT 4 COLS: Receivables, Budgets, Upcoming Bills, Optional AI Insights */}
            <div className="min-w-0 space-y-6 lg:col-span-4">
              {/* Friends & Receivables */}
              <Panel className="p-5">
                <SectionHeader
                  title="Friends & Receivables"
                  description={`Repaid this month: ${formatINR(data.totals.repaymentsReceivedThisMonth)}`}
                  action={
                    <Link href="/friends" className="text-xs font-medium text-[var(--brand)] hover:underline">
                      Manage →
                    </Link>
                  }
                />
                {friendsWithDues.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)]">All friend balances are settled.</p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {friendsWithDues.slice(0, 5).map((f) => (
                      <Link
                        key={f.id}
                        href={`/friends/${f.id}`}
                        className="flex items-center justify-between py-2.5 text-sm transition-colors hover:text-[var(--brand)]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
                            <Users className="h-3.5 w-3.5 text-[var(--warning)]" aria-hidden="true" />
                            <span className="truncate">{f.name}</span>
                          </div>
                          <div className="text-xs text-[var(--ink-muted)]">
                            {f.unpaidBillsCount} unpaid bill{f.unpaidBillsCount === 1 ? "" : "s"}
                          </div>
                        </div>
                        <span className="font-mono-num text-sm font-semibold text-[var(--warning)]">
                          {formatINR(f.outstanding)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </Panel>

              {/* Budget Progress */}
              <Panel className="p-5">
                <SectionHeader
                  title="Budget Utilization"
                  action={
                    <Link href="/budgets" className="text-xs font-medium text-[var(--brand)] hover:underline">
                      Budgets →
                    </Link>
                  }
                />
                {data.budgetsProgress.length === 0 ? (
                  <div className="text-xs text-[var(--ink-muted)]">
                    No active budgets yet.{" "}
                    <Link href="/budgets" className="font-medium text-[var(--brand)] hover:underline">
                      Set a limit
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {data.budgetsProgress.slice(0, 4).map((b) => {
                      const exceeded = Number(b.spentAmount) > Number(b.limitAmount);
                      const warn = !exceeded && b.pct >= b.warningThresholdPct;
                      const barColor = exceeded
                        ? "bg-[var(--negative)]"
                        : warn
                          ? "bg-[var(--warning)]"
                          : "bg-[var(--brand)]";
                      return (
                        <div key={b.id}>
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="font-medium text-[var(--ink)]">{b.name}</span>
                            <span className="font-mono-num text-[var(--ink-muted)]">
                              {formatINR(b.spentAmount)} / {formatINR(b.limitAmount)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${b.pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>

              {/* Upcoming Recurring Bills */}
              <Panel className="p-5">
                <SectionHeader
                  title="Upcoming Bills & EMIs"
                  action={
                    <Link href="/recurring" className="text-xs font-medium text-[var(--brand)] hover:underline">
                      Calendar →
                    </Link>
                  }
                />
                {data.upcomingRecurring.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)]">No recurring bills scheduled.</p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {data.upcomingRecurring.slice(0, 4).map((r) => (
                      <div key={String(r.id)} className="flex items-center justify-between py-2.5 text-sm">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                            <CalendarClock className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                            <span className="truncate">{String(r.title)}</span>
                          </div>
                          <div className="text-xs text-[var(--ink-muted)]">
                            Due {formatDateIN(String(r.next_due_date))}
                          </div>
                        </div>
                        <span className="font-mono-num text-sm font-semibold text-[var(--ink)]">
                          {formatINR(String(r.amount))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              {/* Optional Groq AI Insights */}
              <Panel className="p-5">
                <SectionHeader
                  title="Ledger Insights"
                  description="Aggregated summaries only — zero raw SMS or bank IDs sent"
                  action={
                    insightsSource ? (
                      <Badge tone={insightsSource === "groq" ? "teal" : "neutral"}>
                        {insightsSource === "groq" ? "Groq AI" : "Deterministic"}
                      </Badge>
                    ) : undefined
                  }
                />

                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => runInsights()}
                  disabled={loadingAi}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--brand)]" aria-hidden="true" />
                  {loadingAi ? "Analyzing…" : "Generate Monthly Insights"}
                </Button>

                {insights && insights.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-xs text-[var(--ink-secondary)]">
                    {insights.map((line, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 leading-relaxed"
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (question.trim()) runInsights(question.trim());
                  }}
                  className="mt-3 flex gap-2"
                >
                  <Input
                    aria-label="Ask a question about your aggregated spending"
                    placeholder="Ask about this month…"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="secondary" disabled={loadingAi || !question.trim()}>
                    Ask
                  </Button>
                </form>

                {aiAnswer && (
                  <div className="mt-2.5 rounded-lg border border-[var(--brand)]/20 bg-[var(--brand-soft)] px-3 py-2 text-xs text-[var(--ink)]">
                    {aiAnswer}
                  </div>
                )}
              </Panel>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
