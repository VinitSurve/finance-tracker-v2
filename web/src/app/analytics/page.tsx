"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button, Input, Panel, SectionHeader } from "@/components/ui/primitives";
import { downloadAnalyticsPdf, downloadTransactionsCsv, type ExportTxnRow } from "@/lib/export";
import { formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

interface AnalyticsPayload {
  daily: Array<{ date: string; personal: string; familyFunded: string; income: string }>;
  topMerchants: Array<{ merchant: string; total: string }>;
  categories: Array<{ name: string; color: string; personal: string; familyFunded: string; total: string }>;
  ledgerTotals: {
    income: string;
    personalSpending: string;
    familyFundedSpending: string;
    outstandingReceivables: string;
    writtenOffDebt: string;
  };
}

export default function AnalyticsPage() {
  const { data: dash, isOffline, cachedAt } = useFinanceData();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [granularity, setGranularity] = useState<"DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY">("MONTHLY");
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [txns, setTxns] = useState<ExportTxnRow[]>([]);

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    const [aRes, tRes] = await Promise.all([
      fetch(`/api/analytics?${sp.toString()}`, { cache: "no-store" }),
      fetch(`/api/transactions?pageSize=100${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`, {
        cache: "no-store",
      }),
    ]);
    if (aRes.ok) setAnalytics(await aRes.json());
    if (tRes.ok) {
      const tj = await tRes.json();
      setTxns(tj.items ?? []);
    }
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  function groupSeries() {
    const rows = analytics?.daily ?? [];
    const grouped = new Map<string, { personal: number; family: number; income: number }>();
    for (const r of rows) {
      let key = r.date;
      if (granularity === "MONTHLY") key = r.date.slice(0, 7);
      else if (granularity === "YEARLY") key = r.date.slice(0, 4);
      else if (granularity === "WEEKLY") {
        const d = new Date(`${r.date}T00:00:00Z`);
        const day = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() - day + 1);
        key = `Wk ${d.toISOString().slice(0, 10)}`;
      }
      const cur = grouped.get(key) ?? { personal: 0, family: 0, income: 0 };
      cur.personal += Number(r.personal);
      cur.family += Number(r.familyFunded);
      cur.income += Number(r.income);
      grouped.set(key, cur);
    }
    return Array.from(grouped.entries()).map(([label, v]) => ({ label, ...v }));
  }

  const series = groupSeries();

  return (
    <AppShell
      title="Analytics & Reports"
      subtitle="Ledger-reconciled expenditure, income, family-funded separation, heatmap & exports"
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => downloadTransactionsCsv(txns)} disabled={txns.length === 0}>
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadAnalyticsPdf(txns, {
                combinedBalance: dash?.totals.combinedBalance ?? "0",
                income: analytics?.ledgerTotals.income ?? "0",
                personalSpending: analytics?.ledgerTotals.personalSpending ?? "0",
                familyFundedSpending: analytics?.ledgerTotals.familyFundedSpending ?? "0",
                outstandingReceivables: analytics?.ledgerTotals.outstandingReceivables ?? "0",
              })
            }
            disabled={txns.length === 0}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export PDF
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <Panel className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const).map((g) => (
                <Button
                  key={g}
                  size="sm"
                  variant={granularity === g ? "primary" : "outline"}
                  onClick={() => setGranularity(g)}
                >
                  {g}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Start date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
              <span className="text-xs text-[var(--ink-muted)]">to</span>
              <Input aria-label="End date" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
            </div>
          </div>
        </Panel>

        {analytics && (
          <>
            <Panel className="grid divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x lg:grid-cols-5 lg:divide-y-0">
              <div className="p-4">
                <div className="text-xs text-[var(--ink-muted)]">Ledger Income</div>
                <div className="mt-1 font-mono-num text-xl font-semibold text-[var(--positive)]">
                  {formatINR(analytics.ledgerTotals.income)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-[var(--ink-muted)]">Personal Spending</div>
                <div className="mt-1 font-mono-num text-xl font-semibold text-[var(--negative)]">
                  {formatINR(analytics.ledgerTotals.personalSpending)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-[var(--ink-muted)]">Family-Funded</div>
                <div className="mt-1 font-mono-num text-xl font-semibold text-[var(--transfer)]">
                  {formatINR(analytics.ledgerTotals.familyFundedSpending)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-[var(--ink-muted)]">Open Receivables</div>
                <div className="mt-1 font-mono-num text-xl font-semibold text-[var(--warning)]">
                  {formatINR(analytics.ledgerTotals.outstandingReceivables)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-[var(--ink-muted)]">Debt Written Off</div>
                <div className="mt-1 font-mono-num text-xl font-semibold text-[var(--ink-muted)]">
                  {formatINR(analytics.ledgerTotals.writtenOffDebt)}
                </div>
              </div>
            </Panel>

            <div className="grid gap-6 lg:grid-cols-2">
              <Panel className="p-5">
                <SectionHeader title={`${granularity} Expenditure & Income`} />
                {series.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)]">No data in selected range.</p>
                ) : (
                  <div className="space-y-2.5">
                    {series.map((row) => (
                      <div key={row.label} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-num font-semibold text-[var(--ink)]">
                            {granularity === "DAILY" ? formatDateIN(row.label) : row.label}
                          </span>
                          <span className="font-mono-num text-[var(--ink-secondary)]">
                            In {formatINR(row.income)} · Pers {formatINR(row.personal)} · Fam {formatINR(row.family)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel className="p-5">
                <SectionHeader title="Spending Heatmap (Recent Days)" />
                {analytics.daily.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)]">No spending days recorded yet.</p>
                ) : (
                  <div className="grid grid-cols-7 gap-2">
                    {analytics.daily.slice(-28).map((d) => {
                      const amt = Number(d.personal) + Number(d.familyFunded);
                      const intensity =
                        amt === 0
                          ? "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                          : amt < 100
                            ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                            : amt < 500
                              ? "bg-[var(--brand)]/70 text-white"
                              : "bg-[var(--brand)] text-white";
                      return (
                        <div
                          key={d.date}
                          title={`${formatDateIN(d.date)}: ${formatINR(amt)}`}
                          className={`flex h-12 flex-col items-center justify-center rounded-lg border border-[var(--border)] p-1 text-[10px] ${intensity}`}
                        >
                          <span className="font-mono-num font-semibold">{d.date.slice(8)}</span>
                          <span className="truncate font-mono-num">₹{Math.round(amt)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Panel className="overflow-hidden">
                <div className="border-b border-[var(--border)] px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-[var(--ink)]">Top Categories</h2>
                </div>
                {analytics.categories.length === 0 ? (
                  <div className="px-5 py-6 text-xs text-[var(--ink-muted)]">No category breakdown yet.</div>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {analytics.categories.map((c) => (
                      <div key={c.name} className="flex items-center justify-between px-5 py-3 text-sm">
                        <span className="font-medium text-[var(--ink)]">{c.name}</span>
                        <span className="font-mono-num text-xs text-[var(--ink-secondary)]">
                          <strong className="text-sm text-[var(--ink)]">{formatINR(c.total)}</strong> (Personal{" "}
                          {formatINR(c.personal)})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel className="overflow-hidden">
                <div className="border-b border-[var(--border)] px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-[var(--ink)]">Top Merchants / Descriptions</h2>
                </div>
                {analytics.topMerchants.length === 0 ? (
                  <div className="px-5 py-6 text-xs text-[var(--ink-muted)]">No merchant spending yet.</div>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {analytics.topMerchants.map((m) => (
                      <div key={m.merchant} className="flex items-center justify-between px-5 py-3 text-sm">
                        <span className="truncate pr-3 text-[var(--ink)]">{m.merchant}</span>
                        <span className="font-mono-num font-semibold text-[var(--ink)]">{formatINR(m.total)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
