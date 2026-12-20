"use client";

import React, { useEffect, useState } from "react";
import { Plus, Split, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import {
  addMoney,
  computeEqualSplit,
  computePercentageSplit,
  formatDateIN,
  formatINR,
  money,
} from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

type SplitMethod = "EQUAL" | "CUSTOM" | "PERCENTAGE" | "ITEMIZED";

interface SharedRow {
  id: string;
  title: string;
  total_amount: string;
  user_share_amount: string;
  split_method: string;
  occurred_at: string;
  expense_splits: Array<{
    id: string;
    owed_amount: string;
    paid_amount: string;
    written_off_amount: string;
    status: string;
    friends: { id: string; name: string } | null;
  }>;
}

export default function SharedExpensesPage() {
  const { data, isOffline, cachedAt, refresh } = useFinanceData();
  const [sharedList, setSharedList] = useState<SharedRow[]>([]);
  const [title, setTitle] = useState("");
  const [totalAmount, setTotalAmount] = useState("60.00");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("EQUAL");
  const [includeSelf, setIncludeSelf] = useState(true);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [customShares, setCustomShares] = useState<Record<string, string>>({});
  const [userCustomShare, setUserCustomShare] = useState("0");
  const [items, setItems] = useState<Array<{ label: string; amount: string; assignee: string }>>([
    { label: "Vada Pav", amount: "20.00", assignee: "SELF" },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function loadShared() {
    const res = await fetch("/api/shared-expenses", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setSharedList(json.items ?? []);
    }
  }

  useEffect(() => {
    loadShared();
  }, []);

  const activeFriends = (data?.friends ?? []).filter((f) => !f.is_archived);
  const chosenAccount = accountId || data?.accounts[0]?.id || "";

  function toggleFriend(fid: string) {
    setSelectedFriends((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  }

  function previewAllocation(): { userShare: string; splits: Array<{ friend_id: string; owed_amount: number }> } | null {
    if (!totalAmount || Number(totalAmount) <= 0) return null;
    try {
      if (splitMethod === "EQUAL") {
        if (selectedFriends.length === 0) return null;
        const count = selectedFriends.length + (includeSelf ? 1 : 0);
        const shares = computeEqualSplit(totalAmount, count);
        const userShare = includeSelf ? shares[0]!.toFixed(2) : "0.00";
        const friendShares = includeSelf ? shares.slice(1) : shares;
        return {
          userShare,
          splits: selectedFriends.map((fid, i) => ({
            friend_id: fid,
            owed_amount: Number(friendShares[i]!.toFixed(2)),
          })),
        };
      }
      if (splitMethod === "PERCENTAGE") {
        if (selectedFriends.length === 0) return null;
        const keys = [...(includeSelf ? ["SELF"] : []), ...selectedFriends];
        const pcts = keys.map((k) => Number(customShares[k] ?? 0));
        const shares = computePercentageSplit(totalAmount, pcts);
        const userShare = includeSelf ? shares[0]!.toFixed(2) : "0.00";
        const friendShares = includeSelf ? shares.slice(1) : shares;
        return {
          userShare,
          splits: selectedFriends.map((fid, i) => ({
            friend_id: fid,
            owed_amount: Number(friendShares[i]!.toFixed(2)),
          })),
        };
      }
      if (splitMethod === "CUSTOM") {
        if (selectedFriends.length === 0) return null;
        return {
          userShare: includeSelf ? money(userCustomShare).toFixed(2) : "0.00",
          splits: selectedFriends.map((fid) => ({
            friend_id: fid,
            owed_amount: Number(money(customShares[fid] ?? "0").toFixed(2)),
          })),
        };
      }
      const byFriend = new Map<string, number>();
      let selfAmt = 0;
      for (const it of items) {
        const amt = Number(money(it.amount).toFixed(2));
        if (amt <= 0) continue;
        if (it.assignee === "SELF") selfAmt += amt;
        else byFriend.set(it.assignee, (byFriend.get(it.assignee) ?? 0) + amt);
      }
      const splits = Array.from(byFriend.entries()).map(([friend_id, owed_amount]) => ({
        friend_id,
        owed_amount: Number(money(owed_amount).toFixed(2)),
      }));
      if (splits.length === 0) return null;
      return { userShare: money(selfAmt).toFixed(2), splits };
    } catch {
      return null;
    }
  }

  const preview = previewAllocation();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview) {
      setMsg({ type: "err", text: "Select at least one friend and valid split amounts." });
      return;
    }
    const splitSum = addMoney(
      preview.userShare,
      ...preview.splits.map((s) => s.owed_amount)
    );
    const effectiveTotal =
      splitMethod === "ITEMIZED" ? Number(splitSum.toFixed(2)) : Number(money(totalAmount).toFixed(2));
    if (splitSum.minus(effectiveTotal).abs().gt("0.001")) {
      setMsg({
        type: "err",
        text: `Shares (${formatINR(splitSum)}) must equal bill total (${formatINR(effectiveTotal)}).`,
      });
      return;
    }

    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/shared-expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: chosenAccount,
          totalAmount: effectiveTotal,
          userShareAmount: Number(preview.userShare),
          splitMethod,
          title: title.trim(),
          categoryId: categoryId || null,
          splits: preview.splits,
          idempotencyKey: `shared-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to post shared bill");

      setTitle("");
      setMsg({ type: "ok", text: "Shared bill posted to ledger & friend receivables updated." });
      await Promise.all([loadShared(), refresh()]);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Failed" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      title="Shared Expenses"
      subtitle="Split bills accurately — only your share is booked as personal spending"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
    >
      <div className="space-y-6">
        {!data?.isReadOnly && (
          <Panel className="p-5">
            <SectionHeader
              title="Split a Paid Bill"
              action={<Split className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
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

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="sh-title" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Bill Title
                  </label>
                  <Input
                    id="sh-title"
                    placeholder="Three Vada Pavs / Lunch"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="sh-total" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Total Paid (₹)
                  </label>
                  <Input
                    id="sh-total"
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="font-mono-num"
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    disabled={splitMethod === "ITEMIZED"}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="sh-acct" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Paid From
                  </label>
                  <Select id="sh-acct" value={chosenAccount} onChange={(e) => setAccountId(e.target.value)}>
                    {(data?.accounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs font-medium text-[var(--ink-secondary)]">Split Method</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(["EQUAL", "CUSTOM", "PERCENTAGE", "ITEMIZED"] as const).map((m) => (
                      <Button
                        key={m}
                        type="button"
                        size="sm"
                        variant={splitMethod === m ? "primary" : "outline"}
                        onClick={() => setSplitMethod(m)}
                      >
                        {m}
                      </Button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="sh-cat" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Category
                  </label>
                  <Select id="sh-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">Shared Purchase</option>
                    {(data?.categories ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {splitMethod !== "ITEMIZED" ? (
                <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSelf}
                        onChange={(e) => setIncludeSelf(e.target.checked)}
                      />
                      Include my own share
                    </label>
                    {splitMethod === "CUSTOM" && includeSelf && (
                      <Input
                        type="number"
                        step="0.01"
                        className="w-32 font-mono-num"
                        placeholder="Your ₹"
                        value={userCustomShare}
                        onChange={(e) => setUserCustomShare(e.target.value)}
                      />
                    )}
                    {splitMethod === "PERCENTAGE" && includeSelf && (
                      <Input
                        type="number"
                        step="0.01"
                        className="w-28 font-mono-num"
                        placeholder="Your %"
                        value={customShares.SELF ?? ""}
                        onChange={(e) =>
                          setCustomShares((prev) => ({ ...prev, SELF: e.target.value }))
                        }
                      />
                    )}
                  </div>

                  <div className="text-xs font-medium text-[var(--ink-muted)]">Select Friends</div>
                  {activeFriends.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)]">
                      Add friends in Friends & Dues first before splitting a bill.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {activeFriends.map((f) => {
                        const checked = selectedFriends.includes(f.id);
                        return (
                          <div
                            key={f.id}
                            className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
                          >
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleFriend(f.id)}
                              />
                              <span>{f.name}</span>
                            </label>
                            {checked && (splitMethod === "CUSTOM" || splitMethod === "PERCENTAGE") && (
                              <Input
                                type="number"
                                step="0.01"
                                className="w-28 font-mono-num"
                                placeholder={splitMethod === "PERCENTAGE" ? "%" : "₹"}
                                value={customShares[f.id] ?? ""}
                                onChange={(e) =>
                                  setCustomShares((prev) => ({
                                    ...prev,
                                    [f.id]: e.target.value,
                                  }))
                                }
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--ink-muted)]">Line Items</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setItems((prev) => [...prev, { label: "", amount: "0.00", assignee: "SELF" }])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Item
                    </Button>
                  </div>
                  {items.map((it, idx) => (
                    <div key={idx} className="grid gap-2 sm:grid-cols-4">
                      <Input
                        placeholder="Item name"
                        value={it.label}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                          )
                        }
                      />
                      <Input
                        type="number"
                        step="0.01"
                        className="font-mono-num"
                        placeholder="₹"
                        value={it.amount}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x))
                          )
                        }
                      />
                      <Select
                        value={it.assignee}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, assignee: e.target.value } : x))
                          )
                        }
                      >
                        <option value="SELF">Myself</option>
                        {activeFriends.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label="Remove item"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4 text-[var(--negative)]" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {preview && (
                <div className="rounded-lg border border-[var(--brand)]/25 bg-[var(--brand-soft)] px-4 py-2.5 text-xs text-[var(--brand)]">
                  <span className="font-semibold">Split Preview:</span> Personal expense{" "}
                  <span className="font-mono-num font-semibold">{formatINR(preview.userShare)}</span> · Friend receivables{" "}
                  <span className="font-mono-num font-semibold">
                    {formatINR(addMoney(...preview.splits.map((s) => s.owed_amount)))}
                  </span>
                </div>
              )}

              <Button type="submit" disabled={submitting || !preview}>
                {submitting ? "Posting…" : "Post Shared Expense"}
              </Button>
            </form>
          </Panel>
        )}

        <Panel className="overflow-hidden">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--ink)]">Shared Bills History</h2>
          </div>
          {sharedList.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
              No shared bills yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {sharedList.map((bill) => (
                <div key={bill.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-[var(--ink)]">{bill.title}</div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {formatDateIN(bill.occurred_at)} · {bill.split_method} · Your share{" "}
                        <span className="font-mono-num">{formatINR(bill.user_share_amount)}</span>
                      </div>
                    </div>
                    <div className="font-mono-num text-base font-semibold text-[var(--ink)]">
                      {formatINR(bill.total_amount)}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {bill.expense_splits.map((sp) => {
                      const rem =
                        Number(sp.owed_amount) -
                        Number(sp.paid_amount) -
                        Number(sp.written_off_amount);
                      return (
                        <Badge
                          key={sp.id}
                          tone={
                            sp.status === "SETTLED"
                              ? "emerald"
                              : sp.status === "WRITTEN_OFF"
                                ? "neutral"
                                : "amber"
                          }
                        >
                          {sp.friends?.name ?? "Friend"}: {formatINR(sp.owed_amount)} (Left{" "}
                          {formatINR(rem)} · {sp.status})
                        </Badge>
                      );
                    })}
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
