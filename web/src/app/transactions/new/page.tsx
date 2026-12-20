"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Button, Card, Input, Select } from "@/components/ui/primitives";
import { formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

type ComposerMode =
  | "EXPENSE"
  | "INCOME"
  | "INTERNAL_TRANSFER"
  | "FUNDED_PURCHASE"
  | "CASH_UPI_EXCHANGE"
  | "REFUND";

export default function NewTransactionPage() {
  const router = useRouter();
  const { data, isOffline, cachedAt, refresh } = useFinanceData();

  const [mode, setMode] = useState<ComposerMode>("EXPENSE");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [merchant, setMerchant] = useState("");
  const [accountId, setAccountId] = useState("");
  const [counterpartyId, setCounterpartyId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [personId, setPersonId] = useState("");
  const [fundingRole, setFundingRole] = useState<"PURCHASE" | "CONTRIBUTION">("PURCHASE");
  const [exchangeLeg, setExchangeLeg] = useState<"BOTH" | "CASH_RECEIVED" | "UPI_SENT">("BOTH");
  const [occurredLocal, setOccurredLocal] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAccount = accountId || data?.accounts[0]?.id || "";
  const selectedCounterparty = counterpartyId || data?.accounts[1]?.id || "";
  const selectedPerson = personId || data?.people[0]?.id || "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const occurredAt = new Date(occurredLocal).toISOString();
      const payload: Record<string, unknown> = {
        txnType: mode,
        amount: Number(amount),
        accountId: selectedAccount,
        description: description.trim() || `${mode} entry`,
        merchant: merchant.trim() || null,
        categoryId: categoryId || null,
        occurredAt,
        notes: notes.trim() || null,
        idempotencyKey: `web-${mode}-${Date.now()}`,
      };

      if (mode === "INTERNAL_TRANSFER") {
        payload.counterpartyAccountId = selectedCounterparty;
      } else if (mode === "FUNDED_PURCHASE") {
        payload.fundedByPersonId = selectedPerson;
        payload.fundingRole = fundingRole;
      } else if (mode === "CASH_UPI_EXCHANGE") {
        payload.fundedByPersonId = selectedPerson || null;
        if (exchangeLeg === "BOTH") {
          payload.counterpartyAccountId = selectedCounterparty;
        } else {
          payload.exchangeLeg = exchangeLeg;
        }
      }

      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to post transaction");

      await refresh();
      router.push("/transactions");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      title="New Transaction"
      subtitle="Balanced double-entry ledger composer"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
    >
      {data?.isReadOnly ? (
        <Card>Mobile browser/PWA is read-only. Switch to Desktop Web or Android Companion.</Card>
      ) : (
        <Card className="max-w-2xl">
          <div className="mb-5 flex flex-wrap gap-2">
            {(
              [
                ["EXPENSE", "Personal Expense"],
                ["INCOME", "Income"],
                ["FUNDED_PURCHASE", "Family-Funded"],
                ["CASH_UPI_EXCHANGE", "Cash ↔ UPI Exchange"],
                ["INTERNAL_TRANSFER", "Account Transfer"],
                ["REFUND", "Refund"],
              ] as const
            ).map(([k, label]) => (
              <Button
                key={k}
                type="button"
                size="sm"
                variant={mode === k ? "primary" : "outline"}
                onClick={() => setMode(k)}
              >
                {label}
              </Button>
            ))}
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Amount (INR ₹)</label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="60.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Date & Time</label>
                <Input
                  type="datetime-local"
                  value={occurredLocal}
                  onChange={(e) => setOccurredLocal(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Description</label>
              <Input
                placeholder={
                  mode === "FUNDED_PURCHASE"
                    ? "Milk via GPay / Cash from Mother"
                    : mode === "CASH_UPI_EXCHANGE"
                      ? "Cash from Brother, sent via GPay"
                      : "Groceries, lunch, salary..."
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">
                  {mode === "INTERNAL_TRANSFER"
                    ? "Source Account"
                    : mode === "CASH_UPI_EXCHANGE" && exchangeLeg === "BOTH"
                      ? "Cash Receiving Account (e.g. Wallet)"
                      : "Account"}
                </label>
                <Select value={selectedAccount} onChange={(e) => setAccountId(e.target.value)}>
                  {(data?.accounts ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatINR(a.current_balance)})
                    </option>
                  ))}
                </Select>
              </div>

              {(mode === "INTERNAL_TRANSFER" ||
                (mode === "CASH_UPI_EXCHANGE" && exchangeLeg === "BOTH")) && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    {mode === "INTERNAL_TRANSFER"
                      ? "Destination Account"
                      : "UPI Sending Account (e.g. Bank)"}
                  </label>
                  <Select
                    value={selectedCounterparty}
                    onChange={(e) => setCounterpartyId(e.target.value)}
                  >
                    {(data?.accounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatINR(a.current_balance)})
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {(mode === "EXPENSE" || mode === "INCOME" || mode === "FUNDED_PURCHASE") && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">Category</label>
                  <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">Uncategorized</option>
                    {(data?.categories ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>

            {mode === "FUNDED_PURCHASE" && (
              <div className="grid gap-4 rounded-xl border border-blue-200 bg-blue-50/60 p-3 sm:grid-cols-2 dark:border-blue-900 dark:bg-blue-950/30">
                <div>
                  <label className="mb-1 block text-xs font-medium">Family Member / Source</label>
                  <Select value={selectedPerson} onChange={(e) => setPersonId(e.target.value)}>
                    {(data?.people ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.relationship})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Event Role</label>
                  <Select
                    value={fundingRole}
                    onChange={(e) => setFundingRole(e.target.value as "PURCHASE" | "CONTRIBUTION")}
                  >
                    <option value="PURCHASE">Purchase paid on their behalf (-Account)</option>
                    <option value="CONTRIBUTION">Cash/money received from them (+Account)</option>
                  </Select>
                </div>
              </div>
            )}

            {mode === "CASH_UPI_EXCHANGE" && (
              <div className="grid gap-4 rounded-xl border border-cyan-200 bg-cyan-50/60 p-3 sm:grid-cols-2 dark:border-cyan-900 dark:bg-cyan-950/30">
                <div>
                  <label className="mb-1 block text-xs font-medium">Person</label>
                  <Select value={selectedPerson} onChange={(e) => setPersonId(e.target.value)}>
                    {(data?.people ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Exchange Mode</label>
                  <Select
                    value={exchangeLeg}
                    onChange={(e) => setExchangeLeg(e.target.value as "BOTH" | "CASH_RECEIVED" | "UPI_SENT")}
                  >
                    <option value="BOTH">Simultaneous (Wallet + and Bank -)</option>
                    <option value="CASH_RECEIVED">Cash Received Leg Only (+Wallet)</option>
                    <option value="UPI_SENT">UPI Sent Leg Only (-Bank)</option>
                  </Select>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Merchant (optional)</label>
                <Input
                  placeholder="CHIRAG MEDICAL"
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Notes (optional)</label>
                <Input
                  placeholder="Optional reference"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => router.back()}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting..." : "Post Balanced Transaction"}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </AppShell>
  );
}
