"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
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
          <div className="grid gap-4 sm:grid-cols-4">
            <Card>
              <div className="text-xs text-slate-500">Current Outstanding</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-600">
                {formatINR(outstanding)}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Total Shared</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{formatINR(totalOwed)}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Amount Repaid</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
                {formatINR(totalPaid)}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Written Off</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-500">
                {formatINR(totalWo)}
              </div>
            </Card>
          </div>

          {msg && (
            <Card className={msg.type === "ok" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-rose-300 bg-rose-50 text-rose-900"}>
              {msg.text}
            </Card>
          )}

          {!dash?.isReadOnly && Number(outstanding) > 0 && (
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <h2 className="mb-3 font-semibold">Record Repayment</h2>
                <form onSubmit={handleRepayment} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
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
                    <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                      <div className="font-medium text-slate-500">
                        Optional Manual Bill Allocation (leave blank for oldest-first FIFO):
                      </div>
                      {unpaidSplits.map((sp) => {
                        const rem = subMoney(sp.owed_amount, addMoney(sp.paid_amount, sp.written_off_amount));
                        return (
                          <div key={sp.id} className="flex items-center justify-between gap-2">
                            <span>
                              {sp.shared_expenses?.title ?? "Bill"} (Rem {formatINR(rem)})
                            </span>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              className="w-28"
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
              </Card>

              <Card>
                <h2 className="mb-3 font-semibold">Write Off Debt (Forgive)</h2>
                <p className="mb-3 text-xs text-slate-500">
                  Reduces receivable without recording received cash or income.
                </p>
                <form onSubmit={handleWriteOff} className="space-y-3">
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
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
              </Card>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <h2 className="mb-3 font-semibold">Shared Purchase History</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {detail.splits.map((sp) => {
                  const rem = subMoney(sp.owed_amount, addMoney(sp.paid_amount, sp.written_off_amount));
                  return (
                    <div key={sp.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-medium">{sp.shared_expenses?.title ?? "Shared Expense"}</div>
                        <div className="text-xs text-slate-500">
                          {sp.shared_expenses?.occurred_at
                            ? formatDateIN(sp.shared_expenses.occurred_at)
                            : ""}
                          {" · "}Paid {formatINR(sp.paid_amount)} · Left {formatINR(rem)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold tabular-nums">{formatINR(sp.owed_amount)}</div>
                        <Badge tone={sp.status === "SETTLED" ? "emerald" : "amber"}>{sp.status}</Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card>
              <h2 className="mb-3 font-semibold">Repayment History</h2>
              {detail.repayments.length === 0 ? (
                <p className="text-sm text-slate-500">No repayments recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.repayments.map((rep) => (
                    <div key={rep.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-medium">{rep.accounts?.name ?? "Account"}</div>
                        <div className="text-xs text-slate-500">
                          {formatDateIN(rep.received_at)}
                          {rep.notes ? ` · ${rep.notes}` : ""}
                        </div>
                      </div>
                      <div className="font-semibold tabular-nums text-emerald-600">
                        +{formatINR(rep.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : (
        <Card className="h-40 animate-pulse" />
      )}
    </AppShell>
  );
}
