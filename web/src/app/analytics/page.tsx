"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button, Card, Input } from "@/components/ui/primitives";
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
      subtitle="Ledger-reconciled expenditure, income, family-funded split, heatmap & exports"
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => downloadTransactionsCsv(txns)} disabled={txns.length === 0}>
            <FileSpreadsheet className="h-4 w-4" /> Export CSV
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
            <Download className="h-4 w-4" /> Export PDF
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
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
            <div className="flex items-center gap-2">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
              <span className="text-xs text-slate-500">to</span>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
            </div>
          </div>
        </Card>

        {analytics && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Card>
                <div className="text-xs text-slate-500">Ledger Income</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-emerald-600">
                  {formatINR(analytics.ledgerTotals.income)}
                </div>
              </Card>
              <Card>
                <div className="text-xs text-slate-500">Personal Spending</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-rose-600">
                  {formatINR(analytics.ledgerTotals.personalSpending)}
                </div>
              </Card>
              <Card>
                <div className="text-xs text-slate-500">Family-Funded</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-blue-600">
                  {formatINR(analytics.ledgerTotals.familyFundedSpending)}
                </div>
              </Card>
              <Card>
                <div className="text-xs text-slate-500">Open Receivables</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-amber-600">
                  {formatINR(analytics.ledgerTotals.outstandingReceivables)}
                </div>
              </Card>
              <Card>
                <div className="text-xs text-slate-500">Debt Written Off</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-slate-500">
                  {formatINR(analytics.ledgerTotals.writtenOffDebt)}
                </div>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <h2 className="mb-3 font-semibold">{granularity} Expenditure & Income</h2>
                {series.length === 0 ? (
                  <p className="text-sm text-slate-500">No data in selected range.</p>
                ) : (
                  <div className="space-y-3">
                    {series.map((row) => (
                      <div key={row.label} className="rounded-xl border border-slate-100 p-3 text-xs dark:border-slate-800">
                        <div className="flex justify-between font-medium">
                          <span>{granularity === "DAILY" ? formatDateIN(row.label) : row.label}</span>
                          <span className="tabular-nums">
                            In {formatINR(row.income)} · Personal {formatINR(row.personal)} · Family {formatINR(row.family)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <h2 className="mb-3 font-semibold">Spending Heatmap (Recent Days)</h2>
                {analytics.daily.length === 0 ? (
                  <p className="text-sm text-slate-500">No spending days recorded yet.</p>
                ) : (
                  <div className="grid grid-cols-7 gap-2">
                    {analytics.daily.slice(-28).map((d) => {
                      const amt = Number(d.personal) + Number(d.familyFunded);
                      const intensity =
                        amt === 0
                          ? "bg-slate-100 dark:bg-slate-800"
                          : amt < 100
                            ? "bg-teal-200 dark:bg-teal-900"
                            : amt < 500
                              ? "bg-teal-400 dark:bg-teal-700"
                              : "bg-teal-700 text-white dark:bg-teal-500";
                      return (
                        <div
                          key={d.date}
                          title={`${formatDateIN(d.date)}: ${formatINR(amt)}`}
                          className={`flex h-12 flex-col items-center justify-center rounded-lg p-1 text-[10px] ${intensity}`}
                        >
                          <span className="font-semibold">{d.date.slice(8)}</span>
                          <span className="truncate tabular-nums">₹{Math.round(amt)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <h2 className="mb-3 font-semibold">Top Categories</h2>
                {analytics.categories.length === 0 ? (
                  <p className="text-sm text-slate-500">No category breakdown yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {analytics.categories.map((c) => (
                      <div key={c.name} className="flex items-center justify-between py-2 text-sm">
                        <span>{c.name}</span>
                        <span className="tabular-nums font-medium">
                          {formatINR(c.total)} (Personal {formatINR(c.personal)})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <h2 className="mb-3 font-semibold">Top Merchants / Descriptions</h2>
                {analytics.topMerchants.length === 0 ? (
                  <p className="text-sm text-slate-500">No merchant spending yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {analytics.topMerchants.map((m) => (
                      <div key={m.merchant} className="flex items-center justify-between py-2 text-sm">
                        <span className="truncate pr-3">{m.merchant}</span>
                        <span className="tabular-nums font-semibold">{formatINR(m.total)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
