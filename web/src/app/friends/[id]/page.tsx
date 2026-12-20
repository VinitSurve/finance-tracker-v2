"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import { addMoney, formatDateIN, formatINR, subMoney } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

interface FriendDetail {
  friend: { id: string; name: string; upi_vpa: string | null; phone: string | null; notes: string | null };
  splits: Array<{
    id: string;
    owed_amount: string;
    paid_amount: string;
    written_off_amount: string;
    status: string;
    shared_expenses: { id: string; title: string; total_amount: string; occurred_at: string } | null;
  }>;
  repayments: Array<{
    id: string;
    amount: string;
    received_at: string;
    notes: string | null;
    accounts: { name: string } | null;
  }>;
}

export default function FriendProfilePage() {
  const params = useParams<{ id: string }>();
  const friendId = params.id;
  const { data: dash, isOffline, cachedAt, refresh: refreshDash } = useFinanceData();
  const [detail, setDetail] = useState<FriendDetail | null>(null);
  const [accountId, setAccountId] = useState("");
  const [repayAmount, setRepayAmount] = useState("");
  const [manualAlloc, setManualAlloc] = useState<Record<string, string>>({});
  const [repayNotes, setRepayNotes] = useState("");
  const [woAmount, setWoAmount] = useState("");
  const [woReason, setWoReason] = useState("Forgiven balance");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadDetail = useCallback(async () => {
    const res = await fetch(`/api/friends/${friendId}`, { cache: "no-store" });
    if (res.ok) {
      setDetail(await res.json());
    }
  }, [friendId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const selectedAccount = accountId || dash?.accounts[0]?.id || "";
  const unpaidSplits = (detail?.splits ?? []).filter(
    (s) => s.status === "UNPAID" || s.status === "PARTIAL"
  );

  const totalOwed = addMoney(...(detail?.splits ?? []).map((s) => s.owed_amount));
  const totalPaid = addMoney(...(detail?.splits ?? []).map((s) => s.paid_amount));
  const totalWo = addMoney(...(detail?.splits ?? []).map((s) => s.written_off_amount));
  const outstanding = subMoney(totalOwed, totalPaid.plus(totalWo));

  async function handleRepayment(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const allocations = Object.entries(manualAlloc)
      .filter(([, amt]) => Number(amt) > 0)
      .map(([expense_split_id, amt]) => ({ expense_split_id, amount: Number(amt) }));

    const res = await fetch(`/api/friends/${friendId}/repayments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId: selectedAccount,
        amount: Number(repayAmount),
        allocations: allocations.length > 0 ? allocations : null,
        notes: repayNotes || null,
        idempotencyKey: `repay-${friendId}-${Date.now()}`,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: json.error || "Repayment failed" });
      return;
    }
    setRepayAmount("");
    setManualAlloc({});
    setMsg({ type: "ok", text: "Repayment recorded. Not counted as income." });
    await Promise.all([loadDetail(), refreshDash()]);
  }

  async function handleWriteOff(e: React.FormEvent) {
    e.preventDefault();
    if (!confirm(`Confirm writing off ${formatINR(woAmount)} for ${detail?.friend.name}? This reduces outstanding debt without adding received money.`)) {
      return;
    }
    setMsg(null);
    const res = await fetch(`/api/friends/${friendId}/writeoff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: Number(woAmount),
        reason: woReason,
        idempotencyKey: `wo-${friendId}-${Date.now()}`,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: json.error || "Write-off failed" });
      return;
    }
    setWoAmount("");
    setMsg({ type: "ok", text: "Debt write-off recorded." });
    await Promise.all([loadDetail(), refreshDash()]);
  }

  return (
    <AppShell
      title={detail?.friend.name ?? "Friend Ledger"}
      subtitle={detail?.friend.upi_vpa ? `UPI VPA: ${detail.friend.upi_vpa}` : "Friend receivable ledger"}
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
    >
      {detail ? (
        <div className="space-y-6">
          <Panel className="grid divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
            <div className="p-4">
              <div className="text-xs text-[var(--ink-muted)]">Current Outstanding</div>
              <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--warning)]">
                {formatINR(outstanding)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[var(--ink-muted)]">Total Shared</div>
              <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--ink)]">
                {formatINR(totalOwed)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[var(--ink-muted)]">Amount Repaid</div>
              <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--positive)]">
                {formatINR(totalPaid)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[var(--ink-muted)]">Written Off</div>
              <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--ink-muted)]">
                {formatINR(totalWo)}
              </div>
            </div>
          </Panel>

          {msg && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-2.5 text-xs ${
                msg.type === "ok"
                  ? "border-[var(--positive)]/30 bg-[var(--positive-soft)] text-[var(--positive)]"
                  : "border-[var(--negative)]/30 bg-[var(--negative-soft)] text-[var(--negative)]"
              }`}
            >
              {msg.text}
            </div>
          )}

          {!dash?.isReadOnly && Number(outstanding) > 0 && (
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel className="p-5">
                <SectionHeader title="Record Repayment" />
                <form onSubmit={handleRepayment} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="font-mono-num"
                      placeholder="Amount received (₹)"
                      value={repayAmount}
                      onChange={(e) => setRepayAmount(e.target.value)}
                      required
                    />
                    <Select value={selectedAccount} onChange={(e) => setAccountId(e.target.value)}>
                      {(dash?.accounts ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Input
                    placeholder="Notes (optional)"
                    value={repayNotes}
                    onChange={(e) => setRepayNotes(e.target.value)}
                  />
                  {unpaidSplits.length > 0 && (
                    <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                      <div className="font-medium text-[var(--ink-muted)]">
                        Optional Manual Bill Allocation (blank = oldest-first FIFO):
                      </div>
                      {unpaidSplits.map((sp) => {
                        const rem = subMoney(sp.owed_amount, addMoney(sp.paid_amount, sp.written_off_amount));
                        return (
                          <div key={sp.id} className="flex items-center justify-between gap-2">
                            <span>
                              {sp.shared_expenses?.title ?? "Bill"} (Left {formatINR(rem)})
                            </span>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              className="w-28 font-mono-num"
                              placeholder="0.00"
                              value={manualAlloc[sp.id] ?? ""}
                              onChange={(e) =>
                                setManualAlloc((prev) => ({ ...prev, [sp.id]: e.target.value }))
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <Button type="submit">Record Repayment</Button>
                </form>
              </Panel>

              <Panel className="p-5">
                <SectionHeader
                  title="Write Off Debt (Forgive)"
                  description="Reduces receivable without recording received cash or income"
                />
                <form onSubmit={handleWriteOff} className="space-y-3">
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="font-mono-num"
                    placeholder="Write-off amount (₹)"
                    value={woAmount}
                    onChange={(e) => setWoAmount(e.target.value)}
                    required
                  />
                  <Input
                    placeholder="Reason"
                    value={woReason}
                    onChange={(e) => setWoReason(e.target.value)}
                    required
                  />
                  <Button type="submit" variant="outline">
                    Confirm Debt Write-Off
                  </Button>
                </form>
              </Panel>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel className="overflow-hidden">
              <div className="border-b border-[var(--border)] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[var(--ink)]">Shared Purchase History</h2>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {detail.splits.map((sp) => {
                  const rem = subMoney(sp.owed_amount, addMoney(sp.paid_amount, sp.written_off_amount));
                  return (
                    <div key={sp.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <div>
                        <div className="font-medium text-[var(--ink)]">
                          {sp.shared_expenses?.title ?? "Shared Expense"}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)]">
                          {sp.shared_expenses?.occurred_at ? formatDateIN(sp.shared_expenses.occurred_at) : ""}
                          {" · "}Paid {formatINR(sp.paid_amount)} · Left {formatINR(rem)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num font-semibold text-[var(--ink)]">
                          {formatINR(sp.owed_amount)}
                        </div>
                        <Badge tone={sp.status === "SETTLED" ? "emerald" : "amber"}>{sp.status}</Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel className="overflow-hidden">
              <div className="border-b border-[var(--border)] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[var(--ink)]">Repayment History</h2>
              </div>
              {detail.repayments.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                  No repayments recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {detail.repayments.map((rep) => (
                    <div key={rep.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <div>
                        <div className="font-medium text-[var(--ink)]">{rep.accounts?.name ?? "Account"}</div>
                        <div className="text-xs text-[var(--ink-muted)]">
                          {formatDateIN(rep.received_at)}
                          {rep.notes ? ` · ${rep.notes}` : ""}
                        </div>
                      </div>
                      <div className="font-mono-num font-semibold text-[var(--positive)]">
                        +{formatINR(rep.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      ) : (
        <div className="h-44 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
      )}
    </AppShell>
  );
}
