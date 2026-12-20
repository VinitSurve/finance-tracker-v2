"use client";

import React, { useState } from "react";
import { ArrowLeftRight, Landmark, PiggyBank, Wallet } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

export default function AccountsPage() {
  const { data, loading, isOffline, cachedAt, refresh } = useFinanceData();
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("Internal transfer");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const src = fromId || data.accounts[0]?.id || "";
    const dst = toId || data.accounts[1]?.id || "";
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txnType: "INTERNAL_TRANSFER",
          accountId: src,
          counterpartyAccountId: dst,
          amount: Number(amount),
          description: notes || "Internal account transfer",
          idempotencyKey: `xfer-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Transfer failed");
      setAmount("");
      setMsg({ type: "ok", text: "Internal transfer posted. Combined balance unchanged." });
      await refresh();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Transfer failed" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      title="Accounts & Channels"
      subtitle="3 actual accounts · Google Pay / UPI operates strictly on your Bank Account"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
    >
      {loading && !data ? (
        <Card className="h-40 animate-pulse" />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            {data.accounts.map((acc) => {
              const Icon =
                acc.slug === "bank" ? Landmark : acc.slug === "wallet" ? Wallet : PiggyBank;
              const channels = data.paymentMethods.filter((pm) => pm.account_id === acc.id);
              return (
                <Card key={acc.id}>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-sm font-semibold">{acc.name}</div>
                      <div className="text-xs text-slate-500">
                        {acc.institution ?? acc.account_type}
                        {acc.account_suffix ? ` · ****${acc.account_suffix}` : ""}
                      </div>
                    </div>
                    <Icon className="h-5 w-5 text-teal-600" />
                  </div>
                  <div className="mt-4 text-2xl font-bold tabular-nums">
                    {formatINR(acc.current_balance)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Opening snapshot: {formatINR(acc.opening_balance)}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {channels.map((ch) => (
                      <Badge key={ch.id} tone="teal">
                        {ch.name}
                      </Badge>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>

          {!data.isReadOnly && (
            <Card>
              <div className="mb-4 flex items-center gap-2 font-semibold">
                <ArrowLeftRight className="h-4 w-4 text-teal-600" />
                Internal Transfer (Never counted as Income or Expense)
              </div>
              {msg && (
                <div
                  className={`mb-4 rounded-xl px-4 py-2.5 text-sm ${
                    msg.type === "ok"
                      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                      : "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                  }`}
                >
                  {msg.text}
                </div>
              )}
              <form onSubmit={handleTransfer} className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">From Account</label>
                  <Select
                    value={fromId || data.accounts[0]?.id || ""}
                    onChange={(e) => setFromId(e.target.value)}
                  >
                    {data.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatINR(a.current_balance)})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">To Account</label>
                  <Select
                    value={toId || data.accounts[1]?.id || ""}
                    onChange={(e) => setToId(e.target.value)}
                  >
                    {data.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatINR(a.current_balance)})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">Amount (₹)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="1000.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">Note</label>
                  <div className="flex gap-2">
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Wallet to Piggy Bank"
                    />
                    <Button type="submit" disabled={submitting}>
                      {submitting ? "..." : "Move"}
                    </Button>
                  </div>
                </div>
              </form>
            </Card>
          )}

          <Card>
            <h2 className="mb-3 font-semibold">Recent Account Movements</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentTransactions.map((tx) => (
                <div key={String(tx.id)} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium">{String(tx.description)}</div>
                    <div className="text-xs text-slate-500">
                      {formatDateIN(String(tx.effective_date))} · {String(tx.txn_type)}
                    </div>
                  </div>
                  <div className="font-semibold tabular-nums">{formatINR(String(tx.amount))}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
