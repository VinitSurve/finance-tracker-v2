"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Check, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import { formatDateIN, formatINR, todayIST } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

interface RecurringRow {
  id: string;
  title: string;
  txn_type: "EXPENSE" | "INCOME";
  kind: string;
  amount: string;
  frequency: string;
  next_due_date: string;
  accounts: { name: string } | null;
  categories: { name: string } | null;
}

export default function RecurringPage() {
  const { data: dash, isOffline, cachedAt, refresh } = useFinanceData();
  const [items, setItems] = useState<RecurringRow[]>([]);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"SUBSCRIPTION" | "EMI" | "BILL" | "SALARY" | "OTHER">("SUBSCRIPTION");
  const [txnType, setTxnType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<"DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY">("MONTHLY");
  const [nextDueDate, setNextDueDate] = useState(todayIST());
  const [accountId, setAccountId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/recurring", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setItems(json.items ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedAccount = accountId || dash?.accounts[0]?.id || "";

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        kind,
        txnType,
        amount: Number(amount),
        frequency,
        nextDueDate,
        accountId: selectedAccount,
      }),
    });
    if (res.ok) {
      setTitle("");
      setAmount("");
      setMsg("Recurring reminder scheduled (never auto-posts without your confirmation).");
      await load();
    }
  }

  async function confirmPayment(id: string) {
    const res = await fetch(`/api/recurring/${id}/confirm`, { method: "POST" });
    const json = await res.json();
    if (res.ok) {
      setMsg(`Confirmed into ledger. Next due: ${formatDateIN(json.nextDueDate)}.`);
      await Promise.all([load(), refresh()]);
    }
  }

  async function deleteItem(id: string) {
    if (!confirm("Delete this recurring reminder?")) return;
    await fetch(`/api/recurring?id=${id}`, { method: "DELETE" });
    await load();
  }

  const today = todayIST();

  return (
    <AppShell
      title="Recurring Payments & Subscriptions"
      subtitle="Creates due reminders & suggested entries — only posts to ledger upon confirmation"
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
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

        {!dash?.isReadOnly && (
          <Panel className="p-5">
            <SectionHeader
              title="Schedule Subscription / EMI / Bill Reminder"
              action={<CalendarClock className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
            />
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-6">
              <Input
                aria-label="Title"
                placeholder="Title (e.g. Wi-Fi, Rent, EMI)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <Select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                <option value="SUBSCRIPTION">Subscription</option>
                <option value="EMI">EMI</option>
                <option value="BILL">Bill</option>
                <option value="SALARY">Salary</option>
                <option value="OTHER">Other</option>
              </Select>
              <Select aria-label="Type" value={txnType} onChange={(e) => setTxnType(e.target.value as typeof txnType)}>
                <option value="EXPENSE">Expense</option>
                <option value="INCOME">Income</option>
              </Select>
              <Input
                aria-label="Amount"
                type="number"
                step="0.01"
                min="1"
                className="font-mono-num"
                placeholder="Amount (₹)"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <Select aria-label="Frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
                <option value="MONTHLY">Monthly</option>
                <option value="WEEKLY">Weekly</option>
                <option value="DAILY">Daily</option>
                <option value="YEARLY">Yearly</option>
              </Select>
              <div className="flex gap-2">
                <Input aria-label="Next due date" type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} />
                <Button type="submit">Add</Button>
              </div>
            </form>
          </Panel>
        )}

        <Panel className="overflow-hidden">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--ink)]">Upcoming Bill Calendar</h2>
          </div>
          {items.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
              No recurring reminders set up yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {items.map((item) => {
                const overdue = item.next_due_date <= today;
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div>
                      <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
                        <span>{item.title}</span>
                        <Badge tone="neutral">{item.kind}</Badge>
                        {overdue && <Badge tone="amber">Due / Reminder</Badge>}
                      </div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        Due {formatDateIN(item.next_due_date)} · {item.frequency} · {item.accounts?.name ?? ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-num font-semibold text-[var(--ink)]">
                        {formatINR(item.amount)}
                      </span>
                      {!dash?.isReadOnly && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => confirmPayment(item.id)}>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Confirm & Post
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete ${item.title}`}
                            onClick={() => deleteItem(item.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--negative)]" aria-hidden="true" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
