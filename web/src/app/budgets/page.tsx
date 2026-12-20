"use client";

import React, { useCallback, useEffect, useState } from "react";
import { PiggyBank, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import { formatINR, todayIST } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

interface BudgetRow {
  id: string;
  name: string;
  category_id: string | null;
  period_type: "WEEKLY" | "MONTHLY";
  limit_amount: string;
  warning_threshold_pct: number;
  categories: { id: string; name: string; color: string } | null;
}

export default function BudgetsPage() {
  const { data: dash, isOffline, cachedAt } = useFinanceData();
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [expenses, setExpenses] = useState<
    Array<{ category_id: string | null; personal_expense_amount: string; effective_date: string }>
  >([]);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [periodType, setPeriodType] = useState<"MONTHLY" | "WEEKLY">("MONTHLY");
  const [limitAmount, setLimitAmount] = useState("");
  const [threshold, setThreshold] = useState("80");

  const load = useCallback(async () => {
    const res = await fetch("/api/budgets", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setBudgets(json.budgets ?? []);
      setExpenses(json.personalExpenses ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        categoryId: categoryId || null,
        periodType,
        limitAmount: Number(limitAmount),
        warningThresholdPct: Number(threshold),
      }),
    });
    if (res.ok) {
      setName("");
      setLimitAmount("");
      await load();
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this budget?")) return;
    await fetch(`/api/budgets?id=${id}`, { method: "DELETE" });
    await load();
  }

  const today = todayIST();
  const monthPrefix = today.slice(0, 7);
  const weekCutoff = (() => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 6);
    return d.toISOString().slice(0, 10);
  })();

  function computeUsed(b: BudgetRow): number {
    return expenses
      .filter((e) => {
        if (b.category_id && e.category_id !== b.category_id) return false;
        if (b.period_type === "MONTHLY") return e.effective_date.startsWith(monthPrefix);
        return e.effective_date >= weekCutoff;
      })
      .reduce((acc, e) => acc + Number(e.personal_expense_amount), 0);
  }

  return (
    <AppShell
      title="Budgets"
      subtitle="Monthly & weekly personal spending limits (excludes family-funded purchases)"
      isReadOnly={dash?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
    >
      <div className="space-y-6">
        {!dash?.isReadOnly && (
          <Panel className="p-5">
            <SectionHeader
              title="Create Budget"
              action={<PiggyBank className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
            />
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-5">
              <Input
                aria-label="Budget name"
                placeholder="Budget name (e.g. Food)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Select aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">All Personal Spending</option>
                {(dash?.categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Budget period"
                value={periodType}
                onChange={(e) => setPeriodType(e.target.value as "MONTHLY" | "WEEKLY")}
              >
                <option value="MONTHLY">Monthly</option>
                <option value="WEEKLY">Weekly</option>
              </Select>
              <Input
                aria-label="Limit amount"
                type="number"
                step="0.01"
                min="1"
                className="font-mono-num"
                placeholder="Limit (₹)"
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
                required
              />
              <div className="flex gap-2">
                <Input
                  aria-label="Warning threshold percent"
                  type="number"
                  min="1"
                  max="100"
                  placeholder="Warn %"
                  className="w-24 font-mono-num"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                />
                <Button type="submit">Add</Button>
              </div>
            </form>
          </Panel>
        )}

        {budgets.length === 0 ? (
          <Panel className="p-8 text-center text-xs text-[var(--ink-muted)]">
            No budgets configured yet.
          </Panel>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {budgets.map((b) => {
              const used = computeUsed(b);
              const limit = Number(b.limit_amount);
              const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
              const exceeded = used > limit;
              const warning = !exceeded && pct >= b.warning_threshold_pct;
              return (
                <Panel key={b.id} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-[var(--ink)]">{b.name}</div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {b.period_type} · {b.categories?.name ?? "All categories"} · Warn at {b.warning_threshold_pct}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={exceeded ? "rose" : warning ? "amber" : "emerald"}>
                        {exceeded ? "Exceeded" : warning ? "Near Limit" : "On Track"} ({pct}%)
                      </Badge>
                      {!dash?.isReadOnly && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${b.name}`}
                          onClick={() => handleDelete(b.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--negative)]" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 flex justify-between font-mono-num text-xs text-[var(--ink-secondary)]">
                    <span>Spent: {formatINR(used)}</span>
                    <span>Limit: {formatINR(limit)}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                    <div
                      className={`h-full rounded-full ${
                        exceeded
                          ? "bg-[var(--negative)]"
                          : warning
                            ? "bg-[var(--warning)]"
                            : "bg-[var(--brand)]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </Panel>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
