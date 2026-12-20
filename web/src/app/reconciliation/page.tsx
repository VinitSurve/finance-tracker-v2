"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, MessageSquareText } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import { formatDateIN, formatINR, todayIST } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

interface ReconSession {
  id: string;
  reconcile_date: string;
  status: string;
  made_other_payments: string;
  cash_repayment_received: boolean;
  family_transfer_occurred: boolean;
  reconciliation_items: Array<{
    id: string;
    expected_balance: string;
    actual_balance: string;
    variance_amount: string;
    accounts: { name: string } | null;
  }>;
}

interface SmsEventRow {
  id: string;
  direction: "CREDIT" | "DEBIT" | "UNKNOWN";
  amount: string | null;
  account_suffix: string | null;
  bank_code: string | null;
  upi_ref: string | null;
  counterparty_vpa: string | null;
  merchant: string | null;
  parse_status: string;
  redacted_preview: string | null;
  occurred_at: string | null;
  suggested_friend_id: string | null;
  suggested_refund_txn_id: string | null;
  friends: { id: string; name: string } | null;
}

export default function ReconciliationPage() {
  const { data: dash, isOffline, cachedAt, refresh } = useFinanceData();
  const [sessions, setSessions] = useState<ReconSession[]>([]);
  const [smsEvents, setSmsEvents] = useState<SmsEventRow[]>([]);
  const [reconcileDate, setReconcileDate] = useState(todayIST());
  const [madeOther, setMadeOther] = useState<"YES" | "NO" | "NOT_SURE">("NO");
  const [cashRepay, setCashRepay] = useState(false);
  const [familyXfer, setFamilyXfer] = useState(false);
  const [actualBalances, setActualBalances] = useState<Record<string, string>>({});
  const [rawSmsImport, setRawSmsImport] = useState("");
  const [smsClassif, setSmsClassif] = useState<Record<string, string>>({});
  const [smsFriend, setSmsFriend] = useState<Record<string, string>>({});
  const [smsPerson, setSmsPerson] = useState<Record<string, string>>({});
  const [smsCategory, setSmsCategory] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/reconciliations", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setSessions(json.sessions ?? []);
      setSmsEvents(json.smsEvents ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCompleteReconciliation(e: React.FormEvent) {
    e.preventDefault();
    if (!dash) return;
    setMsg(null);
    const items = dash.accounts.map((a) => ({
      account_id: a.id,
      actual_balance: Number(actualBalances[a.id] ?? a.current_balance),
    }));
    const res = await fetch("/api/reconciliations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reconcileDate,
        madeOtherPayments: madeOther,
        cashRepaymentReceived: cashRepay,
        familyTransferOccurred: familyXfer,
        items,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.error || "Reconciliation failed");
      return;
    }
    setMsg(`Reconciliation completed (${json.adjustments_created} documented adjustment(s)).`);
    await Promise.all([load(), refresh()]);
  }

  async function handleImportSms(e: React.FormEvent) {
    e.preventDefault();
    if (!rawSmsImport.trim()) return;
    setMsg(null);
    const res = await fetch("/api/android/sms-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawMessage: rawSmsImport.trim(), sourceDevice: "web-import" }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.error || "SMS parse failed");
      return;
    }
    setRawSmsImport("");
    setMsg(
      json.duplicate
        ? "Duplicate SMS detected — ignored without creating another event."
        : `Parsed SMS (${json.event?.parse_status}). Review below before posting.`
    );
    await load();
  }

  async function confirmSms(ev: SmsEventRow, action: "CONFIRM" | "IGNORE") {
    if (!dash) return;
    const bankAccount = dash.accounts.find((a) => a.slug === "bank") ?? dash.accounts[0];
    const classification =
      smsClassif[ev.id] ||
      (ev.direction === "CREDIT"
        ? ev.suggested_friend_id
          ? "FRIEND_REPAYMENT"
          : ev.suggested_refund_txn_id
            ? "REFUND"
            : "INCOME"
        : "EXPENSE");

    const res = await fetch(`/api/android/sms-events/${ev.id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        classification,
        accountId: bankAccount?.id,
        categoryId: smsCategory[ev.id] || null,
        friendId: smsFriend[ev.id] || ev.suggested_friend_id || null,
        fundedByPersonId: smsPerson[ev.id] || null,
        linkedTransactionId: ev.suggested_refund_txn_id || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.error || "Confirmation failed");
      return;
    }
    setMsg(action === "IGNORE" ? "SMS marked ignored." : "SMS confirmed and posted to ledger.");
    await Promise.all([load(), refresh()]);
  }

  const pendingSms = smsEvents.filter((e) => e.parse_status === "PENDING_CONFIRMATION");

  return (
    <AppShell
      title="Reconciliation & SMS Review"
      subtitle="Daily 8:15 PM IST check-in, documented balance adjustments & pending SMS queue"
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={pendingSms.length}
    >
      <div className="space-y-6">
        {msg && (
          <div
            role="status"
            className="rounded-lg border border-[var(--brand)]/30 bg-[var(--brand-soft)] px-4 py-2.5 text-xs text-[var(--brand)]"
          >
            {msg}
          </div>
        )}

        <Panel className="p-5">
          <SectionHeader
            title={`Pending Bank SMS Confirmation Queue (${pendingSms.length})`}
            action={<MessageSquareText className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
          />

          {!dash?.isReadOnly && (
            <form onSubmit={handleImportSms} className="mb-4 flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="Paste bank SMS message"
                placeholder="Explicit SMS Share/Import fallback: paste a bank SMS notification to parse & queue…"
                value={rawSmsImport}
                onChange={(e) => setRawSmsImport(e.target.value)}
              />
              <Button type="submit" variant="outline">
                Parse & Queue
              </Button>
            </form>
          )}

          {pendingSms.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              No pending bank SMS events waiting for confirmation.
            </p>
          ) : (
            <div className="space-y-3">
              {pendingSms.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone={ev.direction === "CREDIT" ? "emerald" : "rose"}>
                        {ev.direction}
                      </Badge>
                      <span className="font-mono-num font-semibold text-[var(--ink)]">
                        {formatINR(ev.amount ?? "0")}
                      </span>
                      <span className="text-xs text-[var(--ink-muted)]">
                        {ev.merchant || ev.counterparty_vpa || ""} · Ref{" "}
                        {ev.upi_ref ? `••${ev.upi_ref.slice(-4)}` : "N/A"}
                      </span>
                    </div>
                    <span className="text-xs text-[var(--ink-muted)]">
                      {ev.occurred_at ? formatDateIN(ev.occurred_at) : ""}
                    </span>
                  </div>

                  {ev.friends && (
                    <div className="mt-2 rounded-md border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3 py-1.5 text-xs text-[var(--warning)]">
                      Suggested Friend Repayment Match: <strong>{ev.friends.name}</strong> (confirm explicitly below)
                    </div>
                  )}

                  {!dash?.isReadOnly && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-4">
                      <Select
                        aria-label="Classification"
                        value={
                          smsClassif[ev.id] ||
                          (ev.direction === "CREDIT"
                            ? ev.suggested_friend_id
                              ? "FRIEND_REPAYMENT"
                              : "INCOME"
                            : "EXPENSE")
                        }
                        onChange={(e) =>
                          setSmsClassif((p) => ({ ...p, [ev.id]: e.target.value }))
                        }
                      >
                        {ev.direction === "DEBIT" ? (
                          <>
                            <option value="EXPENSE">Personal Expense</option>
                            <option value="FUNDED_PURCHASE">Family-Funded Purchase</option>
                            <option value="INTERNAL_TRANSFER">Transfer</option>
                          </>
                        ) : (
                          <>
                            <option value="INCOME">Income</option>
                            <option value="FRIEND_REPAYMENT">Friend Repayment</option>
                            <option value="REFUND">Refund</option>
                            <option value="INTERNAL_TRANSFER">Internal Transfer</option>
                          </>
                        )}
                      </Select>

                      <Select
                        aria-label="Category"
                        value={smsCategory[ev.id] || ""}
                        onChange={(e) =>
                          setSmsCategory((p) => ({ ...p, [ev.id]: e.target.value }))
                        }
                      >
                        <option value="">Category (optional)</option>
                        {(dash?.categories ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>

                      {(smsClassif[ev.id] === "FRIEND_REPAYMENT" ||
                        (ev.direction === "CREDIT" && ev.suggested_friend_id)) && (
                        <Select
                          aria-label="Friend"
                          value={smsFriend[ev.id] || ev.suggested_friend_id || ""}
                          onChange={(e) =>
                            setSmsFriend((p) => ({ ...p, [ev.id]: e.target.value }))
                          }
                        >
                          <option value="">Select Friend</option>
                          {(dash?.friends ?? []).map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </Select>
                      )}

                      {smsClassif[ev.id] === "FUNDED_PURCHASE" && (
                        <Select
                          aria-label="Funded by person"
                          value={smsPerson[ev.id] || dash?.people[0]?.id || ""}
                          onChange={(e) =>
                            setSmsPerson((p) => ({ ...p, [ev.id]: e.target.value }))
                          }
                        >
                          {(dash?.people ?? []).map((p) => (
                            <option key={p.id} value={p.id}>
                              Funded by {p.name}
                            </option>
                          ))}
                        </Select>
                      )}

                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => confirmSms(ev, "CONFIRM")}>
                          Confirm
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => confirmSms(ev, "IGNORE")}>
                          Ignore
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>

        {!dash?.isReadOnly && dash && (
          <Panel className="p-5">
            <SectionHeader
              title="Daily 8:15 PM Reconciliation Check-In"
              action={<CheckCircle2 className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
            />
            <form onSubmit={handleCompleteReconciliation} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="rec-date" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Reconciliation Date
                  </label>
                  <Input
                    id="rec-date"
                    type="date"
                    value={reconcileDate}
                    onChange={(e) => setReconcileDate(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="rec-other" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Did you make any other payments today?
                  </label>
                  <Select
                    id="rec-other"
                    value={madeOther}
                    onChange={(e) => setMadeOther(e.target.value as "YES" | "NO" | "NOT_SURE")}
                  >
                    <option value="NO">No</option>
                    <option value="YES">Yes</option>
                    <option value="NOT_SURE">Not sure</option>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cashRepay}
                    onChange={(e) => setCashRepay(e.target.checked)}
                  />
                  Someone paid me back in cash today
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={familyXfer}
                    onChange={(e) => setFamilyXfer(e.target.checked)}
                  />
                  Gave/received money with family today
                </label>
              </div>

              <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                <div className="bg-[var(--bg)] px-3.5 py-2 text-xs font-medium text-[var(--ink-muted)]">
                  Verify Actual Balances (variances create a documented Balance Adjustment)
                </div>
                {dash.accounts.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                    <div>
                      <span className="font-medium text-[var(--ink)]">{a.name}</span>{" "}
                      <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                        (Ledger {formatINR(a.current_balance)})
                      </span>
                    </div>
                    <Input
                      aria-label={`${a.name} actual balance`}
                      type="number"
                      step="0.01"
                      className="w-36 text-right font-mono-num"
                      value={actualBalances[a.id] ?? a.current_balance}
                      onChange={(e) =>
                        setActualBalances((p) => ({ ...p, [a.id]: e.target.value }))
                      }
                    />
                  </div>
                ))}
              </div>

              <Button type="submit">Mark Day Reconciled</Button>
            </form>
          </Panel>
        )}

        <Panel className="overflow-hidden">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--ink)]">Reconciliation History</h2>
          </div>
          {sessions.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
              No reconciliation sessions completed yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {sessions.map((s) => (
                <div key={s.id} className="p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[var(--ink)]">{formatDateIN(s.reconcile_date)}</span>
                    <Badge tone={s.status === "COMPLETED" ? "emerald" : "amber"}>
                      {s.status}
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-[var(--ink-muted)]">
                    {s.reconciliation_items.map((it) => (
                      <span key={it.id} className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-num">
                        {it.accounts?.name}: Actual {formatINR(it.actual_balance)} (Var{" "}
                        {formatINR(it.variance_amount, { showSign: true })})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
