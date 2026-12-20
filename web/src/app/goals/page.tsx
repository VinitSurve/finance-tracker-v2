"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Target, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import { formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

interface GoalRow {
  id: string;
  title: string;
  target_amount: string;
  current_amount: string;
  target_date: string | null;
  status: string;
  accounts: { name: string } | null;
}

export default function GoalsPage() {
  const { data: dash, isOffline, cachedAt } = useFinanceData();
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [title, setTitle] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [targetDate, setTargetDate] = useState("");
  const [linkedAccountId, setLinkedAccountId] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/goals", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setGoals(json.goals ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        targetAmount: Number(targetAmount),
        currentAmount: Number(currentAmount || 0),
        targetDate: targetDate || null,
        linkedAccountId: linkedAccountId || null,
      }),
    });
    if (res.ok) {
      setTitle("");
      setTargetAmount("");
      setCurrentAmount("0");
      await load();
    }
  }

  async function addProgress(goal: GoalRow, delta: number) {
    const next = Math.min(Number(goal.target_amount), Number(goal.current_amount) + delta);
    await fetch("/api/goals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: goal.id,
        currentAmount: next,
        status: next >= Number(goal.target_amount) ? "COMPLETED" : "ACTIVE",
      }),
    });
    await load();
  }

  async function deleteGoal(id: string) {
    if (!confirm("Delete this financial goal?")) return;
    await fetch(`/api/goals?id=${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <AppShell
      title="Financial Goals"
      subtitle="Track savings milestones tied to your accounts"
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
    >
      <div className="space-y-6">
        {!dash?.isReadOnly && (
          <Panel className="p-5">
            <SectionHeader
              title="New Savings Goal"
              action={<Target className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
            />
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-5">
              <Input
                aria-label="Goal title"
                placeholder="Goal title (e.g. Emergency Fund)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <Input
                aria-label="Target amount"
                type="number"
                step="0.01"
                min="1"
                className="font-mono-num"
                placeholder="Target (₹)"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                required
              />
              <Input
                aria-label="Saved so far"
                type="number"
                step="0.01"
                min="0"
                className="font-mono-num"
                placeholder="Saved so far (₹)"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
              />
              <Input aria-label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
              <div className="flex gap-2">
                <Select aria-label="Linked account" value={linkedAccountId} onChange={(e) => setLinkedAccountId(e.target.value)}>
                  <option value="">Any Account</option>
                  {(dash?.accounts ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
                <Button type="submit">Add</Button>
              </div>
            </form>
          </Panel>
        )}

        {goals.length === 0 ? (
          <Panel className="p-8 text-center text-xs text-[var(--ink-muted)]">
            No financial goals created yet.
          </Panel>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {goals.map((g) => {
              const pct = Math.min(
                100,
                Math.round((Number(g.current_amount) / Number(g.target_amount)) * 100)
              );
              return (
                <Panel key={g.id} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-[var(--ink)]">{g.title}</div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {g.accounts?.name ?? "General savings"}
                        {g.target_date ? ` · Target ${formatDateIN(g.target_date)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={g.status === "COMPLETED" ? "emerald" : "teal"}>
                        {g.status} ({pct}%)
                      </Badge>
                      {!dash?.isReadOnly && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${g.title}`}
                          onClick={() => deleteGoal(g.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--negative)]" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 flex justify-between font-mono-num text-xs text-[var(--ink-secondary)]">
                    <span>{formatINR(g.current_amount)}</span>
                    <span>{formatINR(g.target_amount)}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                    <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${pct}%` }} />
                  </div>
                  {!dash?.isReadOnly && g.status !== "COMPLETED" && (
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => addProgress(g, 500)}>
                        +₹500
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => addProgress(g, 1000)}>
                        +₹1,000
                      </Button>
                    </div>
                  )}
                </Panel>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
