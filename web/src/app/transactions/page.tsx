"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, Plus, RotateCcw, Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, Select } from "@/components/ui/primitives";
import { downloadAnalyticsPdf, downloadTransactionsCsv, type ExportTxnRow } from "@/lib/export";
import { formatTxnTypeLabel, getTxnFlow } from "@/lib/format-labels";
import { formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

export default function TransactionsPage() {
  const { data: dash, isOffline, cachedAt, refresh: refreshDash } = useFinanceData();
  const [items, setItems] = useState<
    Array<
      ExportTxnRow & {
        id: string;
        source_type: string;
        metadata?: { funding_role?: string } | null;
        counterparty?: { name?: string } | null;
        people?: { name?: string } | null;
      }
    >
  >([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [type, setType] = useState("ALL");
  const [accountId, setAccountId] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"occurred_at" | "amount">("occurred_at");
  const [dir, setDir] = useState<"desc" | "asc">("desc");
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: "20",
        type,
        accountId,
        sort,
        dir,
      });
      if (from) sp.set("from", from);
      if (to) sp.set("to", to);
      if (q) sp.set("q", q);
      const res = await fetch(`/api/transactions?${sp.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setItems(json.items ?? []);
        setTotal(json.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [page, type, accountId, from, to, q, sort, dir]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleReverse(id: string) {
    if (!confirm("Create an immutable REVERSAL entry for this transaction?")) return;
    setActionMsg(null);
    const res = await fetch(`/api/transactions/${id}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "User reversal from ledger table" }),
    });
    const json = await res.json();
    if (!res.ok) {
      setActionMsg(json.error || "Reversal failed");
    } else {
      setActionMsg("Reversal transaction posted cleanly.");
      await Promise.all([load(), refreshDash()]);
    }
  }

  return (
    <AppShell
      title="Transactions Ledger"
      subtitle="Immutable double-entry postings · corrections create balanced reversal entries"
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={dash?.pendingSmsCount ?? 0}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadTransactionsCsv(items)}
            disabled={items.length === 0}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadAnalyticsPdf(items, {
                combinedBalance: dash?.totals.combinedBalance ?? "0",
                income: dash?.totals.incomeThisMonth ?? "0",
                personalSpending: dash?.totals.personalSpendingThisMonth ?? "0",
                familyFundedSpending: dash?.totals.familyFundedSpendingThisMonth ?? "0",
                outstandingReceivables: dash?.totals.outstandingReceivables ?? "0",
              })
            }
            disabled={items.length === 0}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export PDF
          </Button>
          {!dash?.isReadOnly && (
            <Link href="/transactions/new">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Record Entry
              </Button>
            </Link>
          )}
        </>
      }
    >
      <Panel className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
            <Input
              aria-label="Search transactions by description or merchant"
              className="pl-9"
              placeholder="Search description…"
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
            />
          </div>
          <div>
            <Select
              aria-label="Filter by transaction type"
              value={type}
              onChange={(e) => {
                setPage(1);
                setType(e.target.value);
              }}
            >
              <option value="ALL">All Types</option>
              <option value="EXPENSE">Personal Expense</option>
              <option value="INCOME">Income</option>
              <option value="SHARED_EXPENSE">Shared Bill</option>
              <option value="FRIEND_REPAYMENT">Friend Repayment</option>
              <option value="FUNDED_PURCHASE">Family-Funded</option>
              <option value="CASH_UPI_EXCHANGE">Cash ↔ UPI Exchange</option>
              <option value="INTERNAL_TRANSFER">Internal Transfer</option>
              <option value="REFUND">Refund</option>
              <option value="REVERSAL">Reversal</option>
              <option value="BALANCE_ADJUSTMENT">Balance Adjustment</option>
              <option value="DEBT_WRITEOFF">Debt Write-Off</option>
              <option value="OPENING_BALANCE">Opening Snapshot</option>
            </Select>
          </div>
          <div>
            <Select
              aria-label="Filter by account"
              value={accountId}
              onChange={(e) => {
                setPage(1);
                setAccountId(e.target.value);
              }}
            >
              <option value="ALL">All Accounts</option>
              {(dash?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Input
              aria-label="Start date"
              type="date"
              value={from}
              onChange={(e) => {
                setPage(1);
                setFrom(e.target.value);
              }}
            />
          </div>
          <div>
            <Input
              aria-label="End date"
              type="date"
              value={to}
              onChange={(e) => {
                setPage(1);
                setTo(e.target.value);
              }}
            />
          </div>
          <div>
            <Select
              aria-label="Sort transactions"
              value={`${sort}:${dir}`}
              onChange={(e) => {
                const [s, d] = e.target.value.split(":");
                setSort(s as "occurred_at" | "amount");
                setDir(d as "desc" | "asc");
              }}
            >
              <option value="occurred_at:desc">Newest First</option>
              <option value="occurred_at:asc">Oldest First</option>
              <option value="amount:desc">Highest ₹</option>
              <option value="amount:asc">Lowest ₹</option>
            </Select>
          </div>
        </div>
      </Panel>

      {actionMsg && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-[var(--brand)]/30 bg-[var(--brand-soft)] px-4 py-2.5 text-xs text-[var(--brand)]"
        >
          {actionMsg}
        </div>
      )}

      <Panel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--bg)] text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Classification</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                {!dash?.isReadOnly && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-[var(--ink-muted)]">
                    Loading ledger entries…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-[var(--ink-muted)]">
                    No matching transactions found. Try clearing your filters or record a new entry.
                  </td>
                </tr>
              ) : (
                items.map((tx) => {
                  const flow = getTxnFlow(tx.txn_type, tx.metadata);
                  return (
                    <tr key={tx.id} className="transition-colors hover:bg-[var(--surface-hover)]">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--ink-muted)]">
                        {formatDateIN(tx.effective_date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--ink)]">{tx.description}</div>
                        {(tx.categories?.name || tx.people?.name) && (
                          <div className="text-xs text-[var(--ink-muted)]">
                            {tx.categories?.name ?? ""}
                            {tx.people?.name ? ` · Funded by ${tx.people.name}` : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            flow === "inflow"
                              ? "emerald"
                              : flow === "transfer" || (tx.txn_type === "FUNDED_PURCHASE" && flow === "outflow")
                                ? "blue"
                                : flow === "neutral"
                                  ? "neutral"
                                  : "rose"
                          }
                        >
                          {formatTxnTypeLabel(tx.txn_type, tx.metadata)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--ink-secondary)]">
                        {tx.accounts?.name ?? "-"}
                        {tx.counterparty?.name ? ` → ${tx.counterparty.name}` : ""}
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-3 text-right font-mono-num font-semibold ${
                          flow === "inflow"
                            ? "text-[var(--positive)]"
                            : flow === "transfer"
                              ? "text-[var(--transfer)]"
                              : "text-[var(--ink)]"
                        }`}
                      >
                        {flow === "inflow" ? "+" : flow === "outflow" ? "-" : ""}
                        {formatINR(tx.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={tx.status === "POSTED" ? "emerald" : "rose"}>
                          {tx.status === "POSTED" ? "Posted" : "Reversed"}
                        </Badge>
                      </td>
                      {!dash?.isReadOnly && (
                        <td className="px-4 py-3 text-right">
                          {tx.status === "POSTED" &&
                            tx.txn_type !== "REVERSAL" &&
                            tx.txn_type !== "OPENING_BALANCE" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleReverse(tx.id)}
                                title="Create reversal entry"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reverse
                              </Button>
                            )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3 text-xs text-[var(--ink-muted)]">
          <span className="font-mono-num">
            Page {page} · {total} record{total === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page * 20 >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Panel>
    </AppShell>
  );
}
