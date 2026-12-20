"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Archive, ArrowUpRight, UserPlus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader } from "@/components/ui/primitives";
import { addMoney, formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

export default function FriendsPage() {
  const { data, isOffline, cachedAt, refresh } = useFinanceData();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [upiVpa, setUpiVpa] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone: phone || null, upiVpa: upiVpa || null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add friend");
      setName("");
      setPhone("");
      setUpiVpa("");
      setMsg("Friend added.");
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchive(id: string) {
    const res = await fetch(`/api/friends/${id}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  const friends = data?.friends ?? [];
  const totalOwed = addMoney(...friends.map((f) => f.totalOwed));
  const totalRepaid = addMoney(...friends.map((f) => f.totalRepaid));
  const totalWrittenOff = addMoney(...friends.map((f) => f.totalWrittenOff));
  const totalOutstanding = addMoney(...friends.map((f) => f.outstanding));

  return (
    <AppShell
      title="Friends & Dues"
      subtitle="Internal receivable tracking — repayments settle dues without inflating income"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
    >
      <div className="space-y-6">
        <Panel className="grid divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
          <div className="p-4">
            <div className="text-xs text-[var(--ink-muted)]">Outstanding Receivables</div>
            <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--warning)]">
              {formatINR(totalOutstanding)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[var(--ink-muted)]">Total Shared (All Time)</div>
            <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--ink)]">
              {formatINR(totalOwed)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[var(--ink-muted)]">Total Collected</div>
            <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--positive)]">
              {formatINR(totalRepaid)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[var(--ink-muted)]">Written-Off Debts</div>
            <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--ink-muted)]">
              {formatINR(totalWrittenOff)}
            </div>
          </div>
        </Panel>

        {!data?.isReadOnly && (
          <Panel className="p-5">
            <SectionHeader
              title="Add Friend"
              action={<UserPlus className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
            />
            {msg && (
              <p role="status" className="mb-3 text-xs font-medium text-[var(--brand)]">
                {msg}
              </p>
            )}
            <form onSubmit={handleAddFriend} className="grid gap-3 sm:grid-cols-4">
              <Input
                aria-label="Friend name"
                placeholder="Friend name (e.g. Swapnil)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Input
                aria-label="UPI VPA"
                placeholder="UPI VPA (for SMS matching)"
                value={upiVpa}
                onChange={(e) => setUpiVpa(e.target.value)}
              />
              <Input
                aria-label="Phone number"
                placeholder="Phone (optional)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Button type="submit" disabled={submitting}>
                {submitting ? "Adding…" : "Add Friend"}
              </Button>
            </form>
          </Panel>
        )}

        <Panel className="overflow-hidden">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--ink)]">
              Friends Ledger ({friends.length})
            </h2>
          </div>
          {friends.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
              No friends added yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--bg)] text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  <tr>
                    <th className="px-4 py-3">Friend</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                    <th className="px-4 py-3 text-right">Repaid</th>
                    <th className="px-4 py-3">Oldest Unpaid</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {friends.map((f) => (
                    <tr key={f.id} className="transition-colors hover:bg-[var(--surface-hover)]">
                      <td className="px-4 py-3">
                        <Link
                          href={`/friends/${f.id}`}
                          className="font-medium text-[var(--ink)] hover:text-[var(--brand)]"
                        >
                          {f.name}
                        </Link>
                        <div className="font-mono-num text-xs text-[var(--ink-muted)]">
                          {f.upi_vpa || "No UPI VPA"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {f.is_archived ? (
                          <Badge tone="neutral">Archived</Badge>
                        ) : Number(f.outstanding) > 0 ? (
                          <Badge tone="amber">{f.unpaidBillsCount} unpaid</Badge>
                        ) : (
                          <Badge tone="emerald">Settled</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-[var(--warning)]">
                        {formatINR(f.outstanding)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[var(--positive)]">
                        {formatINR(f.totalRepaid)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--ink-muted)]">
                        {f.oldestUnpaidDate ? formatDateIN(f.oldestUnpaidDate) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link href={`/friends/${f.id}`}>
                            <Button size="sm" variant="outline">
                              Ledger <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </Link>
                          {!data?.isReadOnly && !f.is_archived && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleArchive(f.id)}
                              aria-label={`Archive ${f.name}`}
                              title="Archive or remove friend"
                            >
                              <Archive className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
