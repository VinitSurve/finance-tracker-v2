"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, PlusCircle, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { downloadAnalyticsPdf, downloadTransactionsCsv, type ExportTxnRow } from "@/lib/export";
import { formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

export default function TransactionsPage() {
  const { data: dash, isOffline, cachedAt, refresh: refreshDash } = useFinanceData();
  const [items, setItems] = useState<Array<ExportTxnRow & { id: string; source_type: string; counterparty?: { name?: string } | null; people?: { name?: string } | null }>>([]);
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
      subtitle="Immutable, auditable history · corrections create reversal entries"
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
            <FileSpreadsheet className="h-4 w-4" /> CSV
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
            <Download className="h-4 w-4" /> PDF
          </Button>
          {!dash?.isReadOnly && (
            <Link href="/transactions/new">
              <Button size="sm">
                <PlusCircle className="h-4 w-4" /> New Entry
              </Button>
            </Link>
          )}
        </>
      }
    >
      <Card className="mb-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Input
            placeholder="Search description / merchant"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
          />
          <Select
            value={type}
            onChange={(e) => {
              setPage(1);
              setType(e.target.value);
            }}
          >
            <option value="ALL">All Types</option>
            <option value="EXPENSE">EXPENSE</option>
            <option value="INCOME">INCOME</option>
            <option value="SHARED_EXPENSE">SHARED_EXPENSE</option>
            <option value="FRIEND_REPAYMENT">FRIEND_REPAYMENT</option>
            <option value="FUNDED_PURCHASE">FUNDED_PURCHASE</option>
            <option value="CASH_UPI_EXCHANGE">CASH_UPI_EXCHANGE</option>
            <option value="INTERNAL_TRANSFER">INTERNAL_TRANSFER</option>
            <option value="REFUND">REFUND</option>
            <option value="REVERSAL">REVERSAL</option>
            <option value="BALANCE_ADJUSTMENT">BALANCE_ADJUSTMENT</option>
            <option value="DEBT_WRITEOFF">DEBT_WRITEOFF</option>
            <option value="OPENING_BALANCE">OPENING_BALANCE</option>
          </Select>
          <Select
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
          <Input
            type="date"
            value={from}
            onChange={(e) => {
              setPage(1);
              setFrom(e.target.value);
            }}
          />
          <Input
            type="date"
            value={to}
            onChange={(e) => {
              setPage(1);
              setTo(e.target.value);
            }}
          />
          <Select
            value={`${sort}:${dir}`}
            onChange={(e) => {
              const [s, d] = e.target.value.split(":");
              setSort(s as "occurred_at" | "amount");
              setDir(d as "desc" | "asc");
            }}
          >
            <option value="occurred_at:desc">Newest First</option>
            <option value="occurred_at:asc">Oldest First</option>
            <option value="amount:desc">Highest Amount</option>
            <option value="amount:asc">Lowest Amount</option>
          </Select>
        </div>
      </Card>

      {actionMsg && (
        <Card className="mb-4 border-teal-300 bg-teal-50 py-3 text-sm text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
          {actionMsg}
        </Card>
      )}

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                {!dash?.isReadOnly && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Loading ledger entries...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No matching transactions found.
                  </td>
                </tr>
              ) : (
                items.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatDateIN(tx.effective_date)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{tx.description}</div>
                      <div className="text-xs text-slate-500">
                        {tx.categories?.name ?? ""}
                        {tx.people?.name ? ` · Funded by ${tx.people.name}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{tx.txn_type}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {tx.accounts?.name ?? "-"}
                      {tx.counterparty?.name ? ` → ${tx.counterparty.name}` : ""}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                      {formatINR(tx.amount)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={tx.status === "POSTED" ? "emerald" : "rose"}>
                        {tx.status}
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
                              <RotateCcw className="h-3.5 w-3.5" /> Reverse
                            </Button>
                          )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
          <span>
            Showing page {page} · {total} total records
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
      </Card>
    </AppShell>
  );
}
