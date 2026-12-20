"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Target, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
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
          <Card>
            <div className="mb-3 flex items-center gap-2 font-semibold">
              <Target className="h-4 w-4 text-teal-600" />
              New Savings Goal
            </div>
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-5">
              <Input
                placeholder="Goal title (e.g. Emergency Fund)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <Input
                type="number"
                step="0.01"
                min="1"
                placeholder="Target (₹)"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                required
              />
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="Saved so far (₹)"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
              />
              <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
              <div className="flex gap-2">
                <Select value={linkedAccountId} onChange={(e) => setLinkedAccountId(e.target.value)}>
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
          </Card>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {goals.length === 0 ? (
            <Card className="md:col-span-2">
              <p className="text-sm text-slate-500">No financial goals created yet.</p>
            </Card>
          ) : (
            goals.map((g) => {
              const pct = Math.min(
                100,
                Math.round((Number(g.current_amount) / Number(g.target_amount)) * 100)
              );
              return (
                <Card key={g.id}>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-semibold">{g.title}</div>
                      <div className="text-xs text-slate-500">
                        {g.accounts?.name ?? "General savings"}
                        {g.target_date ? ` · Target ${formatDateIN(g.target_date)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={g.status === "COMPLETED" ? "emerald" : "teal"}>
                        {g.status} ({pct}%)
                      </Badge>
                      {!dash?.isReadOnly && (
                        <Button size="sm" variant="ghost" onClick={() => deleteGoal(g.id)}>
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 flex justify-between text-sm tabular-nums">
                    <span>{formatINR(g.current_amount)}</span>
                    <span>{formatINR(g.target_amount)}</span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full bg-teal-600" style={{ width: `${pct}%` }} />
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
                </Card>
              );
            })
          )}
        </div>
      </div>
    </AppShell>
  );
}
