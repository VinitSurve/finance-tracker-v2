"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Check, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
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
          <Card className="border-teal-300 bg-teal-50 py-3 text-sm text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
            {msg}
          </Card>
        )}

        {!dash?.isReadOnly && (
          <Card>
            <div className="mb-3 flex items-center gap-2 font-semibold">
              <CalendarClock className="h-4 w-4 text-teal-600" />
              Schedule Subscription / EMI / Bill Reminder
            </div>
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-6">
              <Input
                placeholder="Title (e.g. Wi-Fi, Rent, EMI)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                <option value="SUBSCRIPTION">Subscription</option>
                <option value="EMI">EMI</option>
                <option value="BILL">Bill</option>
                <option value="SALARY">Salary</option>
                <option value="OTHER">Other</option>
              </Select>
              <Select value={txnType} onChange={(e) => setTxnType(e.target.value as typeof txnType)}>
                <option value="EXPENSE">Expense</option>
                <option value="INCOME">Income</option>
              </Select>
              <Input
                type="number"
                step="0.01"
                min="1"
                placeholder="Amount (₹)"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <Select value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
                <option value="MONTHLY">Monthly</option>
                <option value="WEEKLY">Weekly</option>
                <option value="DAILY">Daily</option>
                <option value="YEARLY">Yearly</option>
              </Select>
              <div className="flex gap-2">
                <Input type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} />
                <Button type="submit">Add</Button>
              </div>
            </form>
          </Card>
        )}

        <Card>
          <h2 className="mb-3 font-semibold">Upcoming Bill Calendar</h2>
          {items.length === 0 ? (
            <p className="text-sm text-slate-500">No recurring reminders set up yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => {
                const overdue = item.next_due_date <= today;
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <div className="flex items-center gap-2 font-medium">
                        <span>{item.title}</span>
                        <Badge tone="neutral">{item.kind}</Badge>
                        {overdue && <Badge tone="amber">Due / Reminder</Badge>}
                      </div>
                      <div className="text-xs text-slate-500">
                        Due {formatDateIN(item.next_due_date)} · {item.frequency} · {item.accounts?.name ?? ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{formatINR(item.amount)}</span>
                      {!dash?.isReadOnly && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => confirmPayment(item.id)}>
                            <Check className="h-3.5 w-3.5" /> Confirm & Post
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => deleteItem(item.id)}>
                            <Trash2 className="h-4 w-4 text-rose-500" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
