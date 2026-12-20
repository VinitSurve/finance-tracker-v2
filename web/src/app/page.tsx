"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Landmark,
  PiggyBank,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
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
      setInsights(["Unable to fetch AI insights right now; deterministic ledger totals remain accurate."]);
    } finally {
      setLoadingAi(false);
    }
  }

  const acctIcon = (slug: string) => {
    if (slug === "bank") return <Landmark className="h-5 w-5 text-teal-600" />;
    if (slug === "wallet") return <Wallet className="h-5 w-5 text-amber-600" />;
    return <PiggyBank className="h-5 w-5 text-emerald-600" />;
  };

  return (
    <AppShell
      title="Financial Overview"
      subtitle="Actual balances across Bank (GPay/UPI), Physical Wallet, and Piggy Bank"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
      actions={
        <>
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {!data?.isReadOnly && (
            <Link href="/transactions/new">
              <Button size="sm">
                <PlusCircle className="h-4 w-4" />
                Add Transaction
              </Button>
            </Link>
          )}
        </>
      }
    >
      {error && (
        <Card className="mb-5 border-amber-300 bg-amber-50 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </Card>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="h-28 animate-pulse bg-slate-200/60 dark:bg-slate-800/60" />
          ))}
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* Combined Net Liquid Balance + 3 Real Accounts */}
          <div className="grid gap-4 md:grid-cols-4">
            <Card className="border-teal-600/30 bg-gradient-to-br from-teal-700 to-teal-900 text-white">
              <div className="text-xs font-medium uppercase tracking-wider text-teal-100">
                Combined Balance
              </div>
              <div className="mt-2 text-3xl font-bold tabular-nums">
                {formatINR(data.totals.combinedBalance)}
              </div>
              <div className="mt-2 text-xs text-teal-100/90">
                Bank + Wallet + Piggy Bank
              </div>
            </Card>

            {data.accounts.map((acc) => (
              <Card key={acc.id}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    {acc.name}
                  </span>
                  {acctIcon(acc.slug)}
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums">
                  {formatINR(acc.current_balance)}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {acc.slug === "bank"
                    ? "Channel: Google Pay / UPI"
                    : acc.slug === "wallet"
                      ? "Physical cash on hand"
                      : "Home cash savings"}
                </div>
              </Card>
            ))}
          </div>

          {/* Pending alerts bar */}
          {(data.pendingSmsCount > 0 || data.pendingReconciliationDate) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-sm dark:border-teal-900 dark:bg-teal-950/40">
              <div className="flex items-center gap-2.5 text-teal-900 dark:text-teal-200">
                <Bell className="h-4 w-4" />
                <span>
                  {data.pendingSmsCount > 0 && `${data.pendingSmsCount} bank SMS awaiting confirmation. `}
                  {data.pendingReconciliationDate &&
                    `Daily reconciliation pending for ${formatDateIN(data.pendingReconciliationDate)} (8:15 PM IST).`}
                </span>
              </div>
              <Link href="/reconciliation">
                <Button size="sm" variant="outline">
                  Review & Reconcile
                </Button>
              </Link>
            </div>
          )}

          {/* Monthly Accounting KPIs (strictly separated) */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card>
              <div className="text-xs text-slate-500">Income (This Month)</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-emerald-600">
                {formatINR(data.totals.incomeThisMonth)}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">Excludes transfers & repayments</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Personal Spending</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-rose-600">
                {formatINR(data.totals.personalSpendingThisMonth)}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">Your own share net of refunds</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Family-Funded Spending</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-blue-600">
                {formatINR(data.totals.familyFundedSpendingThisMonth)}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">Paid on behalf of family</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Friend Receivables</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-amber-600">
                {formatINR(data.totals.outstandingReceivables)}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Repaid this month: {formatINR(data.totals.repaymentsReceivedThisMonth)}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Savings Rate</div>
              <div className="mt-1 text-xl font-bold tabular-nums">
                {data.totals.savingsRatePct}%
              </div>
              <div className="mt-1 text-[11px] text-slate-400">Based on personal spending</div>
            </Card>
          </div>

          {/* Charts + Groq Insights */}
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Monthly Trend */}
            <Card className="lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-semibold">Monthly Income vs Spending</h2>
                <Link href="/analytics" className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
                  Full Analytics →
                </Link>
              </div>
              {data.monthlyTrend.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No monthly movement yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.monthlyTrend.map((m) => {
                    const maxVal = Math.max(
                      1,
                      ...data.monthlyTrend.flatMap((x) => [
                        Number(x.income),
                        Number(x.personalSpending),
                        Number(x.familyFundedSpending),
                      ])
                    );
                    return (
                      <div key={m.month} className="space-y-1.5">
                        <div className="flex justify-between text-xs font-medium">
                          <span>{m.month}</span>
                          <span className="tabular-nums text-slate-500">
                            In {formatINR(m.income)} · Personal {formatINR(m.personalSpending)} · Family {formatINR(m.familyFundedSpending)}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${Math.min(100, (Number(m.income) / maxVal) * 100)}%` }}
                            />
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full bg-rose-500"
                              style={{ width: `${Math.min(100, (Number(m.personalSpending) / maxVal) * 100)}%` }}
                            />
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full bg-blue-500"
                              style={{ width: `${Math.min(100, (Number(m.familyFundedSpending) / maxVal) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Optional Groq Insights */}
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold">
                  <Sparkles className="h-4 w-4 text-teal-600" />
                  Spending Insights
                </div>
                {insightsSource && (
                  <Badge tone={insightsSource === "groq" ? "teal" : "neutral"}>
                    {insightsSource === "groq" ? "Groq AI" : "Ledger"}
                  </Badge>
                )}
              </div>
              <p className="mb-3 text-xs text-slate-500">
                Uses aggregated totals only — never raw SMS or bank identifiers.
              </p>

              <Button
                size="sm"
                variant="outline"
                className="mb-3 w-full"
                onClick={() => runInsights()}
                disabled={loadingAi}
              >
                {loadingAi ? "Analyzing..." : "Generate Monthly Insights"}
              </Button>

              {insights && (
                <ul className="mb-3 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {insights.map((line, idx) => (
                    <li key={idx} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/70">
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
                className="flex gap-2"
              >
                <Input
                  placeholder="Ask about your spending..."
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={loadingAi || !question.trim()}>
                  Ask
                </Button>
              </form>
              {aiAnswer && (
                <div className="mt-2 rounded-xl bg-teal-50 p-2.5 text-xs text-teal-900 dark:bg-teal-950/50 dark:text-teal-200">
                  {aiAnswer}
                </div>
              )}
            </Card>
          </div>

          {/* Category Distribution + Friends & Recurring */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <h2 className="mb-3 font-semibold">Category Distribution (This Month)</h2>
              {data.categoryDistribution.length === 0 ? (
                <p className="text-sm text-slate-500">No categorized spending this month.</p>
              ) : (
                <div className="space-y-3">
                  {data.categoryDistribution.slice(0, 6).map((cat) => (
                    <div key={cat.categoryId}>
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{cat.name}</span>
                        <span className="tabular-nums">{formatINR(cat.totalAmount)}</span>
                      </div>
                      <div className="mt-1 flex gap-1 text-[11px] text-slate-500">
                        <span>Personal {formatINR(cat.personalAmount)}</span>
                        {Number(cat.familyFundedAmount) > 0 && (
                          <span>· Family {formatINR(cat.familyFundedAmount)}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-semibold">
                  <Users className="h-4 w-4 text-amber-600" />
                  Friends Dues
                </h2>
                <Link href="/friends" className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
                  Manage →
                </Link>
              </div>
              {data.friends.filter((f) => Number(f.outstanding) > 0).length === 0 ? (
                <p className="text-sm text-slate-500">No outstanding friend receivables.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.friends
                    .filter((f) => Number(f.outstanding) > 0)
                    .slice(0, 5)
                    .map((f) => (
                      <Link
                        key={f.id}
                        href={`/friends/${f.id}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                      >
                        <div>
                          <div className="font-medium">{f.name}</div>
                          <div className="text-xs text-slate-500">
                            {f.unpaidBillsCount} unpaid bill(s)
                          </div>
                        </div>
                        <span className="font-semibold tabular-nums text-amber-600">
                          {formatINR(f.outstanding)}
                        </span>
                      </Link>
                    ))}
                </div>
              )}
            </Card>

            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">Upcoming Bills & Recurring</h2>
                <Link href="/recurring" className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
                  View All →
                </Link>
              </div>
              {data.upcomingRecurring.length === 0 ? (
                <p className="text-sm text-slate-500">No upcoming recurring payments scheduled.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.upcomingRecurring.slice(0, 5).map((r) => (
                    <div
                      key={String(r.id)}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
                    >
                      <div>
                        <div className="font-medium">{String(r.title)}</div>
                        <div className="text-xs text-slate-500">
                          Due {formatDateIN(String(r.next_due_date))}
                        </div>
                      </div>
                      <span className="font-semibold tabular-nums">
                        {formatINR(String(r.amount))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Recent Activity */}
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold">Recent Ledger Activity</h2>
              <Link href="/transactions" className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
                All Transactions →
              </Link>
            </div>
            {data.recentTransactions.length === 0 ? (
              <p className="text-sm text-slate-500">No transactions yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentTransactions.map((tx) => {
                  const isInflow =
                    tx.txn_type === "INCOME" ||
                    tx.txn_type === "FRIEND_REPAYMENT" ||
                    tx.txn_type === "REFUND" ||
                    tx.txn_type === "OPENING_BALANCE";
                  return (
                    <div key={String(tx.id)} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
                          {isInflow ? (
                            <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4 text-rose-600" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-medium">{String(tx.description)}</div>
                          <div className="text-xs text-slate-500">
                            {formatDateIN(String(tx.effective_date))} · {String(tx.txn_type)}
                            {(tx.accounts as { name?: string } | null)?.name
                              ? ` · ${(tx.accounts as { name?: string }).name}`
                              : ""}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold tabular-nums">
                          {formatINR(String(tx.amount))}
                        </div>
                        {tx.status === "REVERSED" && <Badge tone="rose">Reversed</Badge>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
