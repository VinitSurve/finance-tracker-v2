"use client";

import React, { useState } from "react";
import { ArrowLeftRight, Landmark, PiggyBank, Wallet } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import { formatTxnTypeLabel, getTxnFlow } from "@/lib/format-labels";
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
      subtitle="Three physical & bank accounts — Google Pay / UPI operates strictly on your Bank Account"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
    >
      {loading && !data ? (
        <div className="h-44 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
      ) : data ? (
        <div className="space-y-6">
          <Panel className="grid divide-y divide-[var(--border)] md:grid-cols-3 md:divide-x md:divide-y-0">
            {data.accounts.map((acc) => {
              const Icon =
                acc.slug === "bank" ? Landmark : acc.slug === "wallet" ? Wallet : PiggyBank;
              const channels = data.paymentMethods.filter((pm) => pm.account_id === acc.id);
              return (
                <div key={acc.id} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[var(--ink)]">{acc.name}</div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {acc.institution ?? acc.account_type}
                        {acc.account_suffix ? ` · ••${acc.account_suffix}` : ""}
                      </div>
                    </div>
                    <Icon className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
                  </div>
                  <div className="mt-3 font-mono-num text-2xl font-semibold text-[var(--ink)]">
                    {formatINR(acc.current_balance)}
                  </div>
                  <div className="mt-1 text-xs text-[var(--ink-muted)]">
                    Opening snapshot: <span className="font-mono-num">{formatINR(acc.opening_balance)}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {channels.map((ch) => (
                      <Badge key={ch.id} tone="teal">
                        {ch.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              );
            })}
          </Panel>

          {!data.isReadOnly && (
            <Panel className="p-5">
              <SectionHeader
                title="Internal Account Transfer"
                description="Rebalance cash across Bank, Physical Wallet, and Piggy Bank without affecting income or spending"
                action={<ArrowLeftRight className="h-4 w-4 text-[var(--transfer)]" aria-hidden="true" />}
              />
              {msg && (
                <div
                  role="status"
                  className={`mb-4 rounded-lg border px-3.5 py-2.5 text-xs ${
                    msg.type === "ok"
                      ? "border-[var(--positive)]/30 bg-[var(--positive-soft)] text-[var(--positive)]"
                      : "border-[var(--negative)]/30 bg-[var(--negative-soft)] text-[var(--negative)]"
                  }`}
                >
                  {msg.text}
                </div>
              )}
              <form onSubmit={handleTransfer} className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="xfer-from" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    From Account
                  </label>
                  <Select
                    id="xfer-from"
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
                  <label htmlFor="xfer-to" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    To Account
                  </label>
                  <Select
                    id="xfer-to"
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
                  <label htmlFor="xfer-amt" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Amount (₹)
                  </label>
                  <Input
                    id="xfer-amt"
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="1000.00"
                    className="font-mono-num"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="xfer-note" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Memo
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="xfer-note"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Wallet to Piggy Bank"
                    />
                    <Button type="submit" disabled={submitting}>
                      {submitting ? "Moving…" : "Move"}
                    </Button>
                  </div>
                </div>
              </form>
            </Panel>
          )}

          <Panel className="overflow-hidden">
            <div className="border-b border-[var(--border)] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[var(--ink)]">Recent Account Movements</h2>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {data.recentTransactions.map((tx) => {
                const meta = tx.metadata as { funding_role?: string } | null;
                const flow = getTxnFlow(String(tx.txn_type), meta);
                return (
                  <div key={String(tx.id)} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[var(--ink)]">{String(tx.description)}</div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {formatDateIN(String(tx.effective_date))} · {formatTxnTypeLabel(String(tx.txn_type), meta)}
                      </div>
                    </div>
                    <div
                      className={`font-mono-num font-semibold ${
                        flow === "inflow"
                          ? "text-[var(--positive)]"
                          : flow === "transfer"
                            ? "text-[var(--transfer)]"
                            : "text-[var(--ink)]"
                      }`}
                    >
                      {formatINR(String(tx.amount))}
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      ) : null}
    </AppShell>
  );
}
