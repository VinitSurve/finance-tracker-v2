"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Archive, UserPlus, Users } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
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
      subtitle="Internal receivable tracking — repayments never inflate personal income"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <div className="text-xs text-slate-500">Outstanding Receivables</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-amber-600">
              {formatINR(totalOutstanding)}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-slate-500">Total Shared (All Time)</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{formatINR(totalOwed)}</div>
          </Card>
          <Card>
            <div className="text-xs text-slate-500">Total Collected</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
              {formatINR(totalRepaid)}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-slate-500">Written-Off Debts</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-500">
              {formatINR(totalWrittenOff)}
            </div>
          </Card>
        </div>

        {!data?.isReadOnly && (
          <Card>
            <div className="mb-3 flex items-center gap-2 font-semibold">
              <UserPlus className="h-4 w-4 text-teal-600" />
              Add Friend
            </div>
            {msg && <p className="mb-3 text-sm text-teal-700 dark:text-teal-300">{msg}</p>}
            <form onSubmit={handleAddFriend} className="grid gap-3 sm:grid-cols-4">
              <Input
                placeholder="Friend name (e.g. Swapnil)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Input
                placeholder="UPI VPA (for SMS matching)"
                value={upiVpa}
                onChange={(e) => setUpiVpa(e.target.value)}
              />
              <Input
                placeholder="Phone (optional)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Button type="submit" disabled={submitting}>
                {submitting ? "Adding..." : "Add Friend"}
              </Button>
            </form>
          </Card>
        )}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {friends.length === 0 ? (
            <Card className="md:col-span-2 lg:col-span-3">
              <p className="text-sm text-slate-500">No friends added yet.</p>
            </Card>
          ) : (
            friends.map((f) => (
              <Card key={f.id} className="flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/friends/${f.id}`}
                        className="text-lg font-semibold hover:text-teal-700 dark:hover:text-teal-400"
                      >
                        {f.name}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {f.upi_vpa || "No UPI VPA"}
                      </div>
                    </div>
                    {f.is_archived ? (
                      <Badge tone="neutral">Archived</Badge>
                    ) : Number(f.outstanding) > 0 ? (
                      <Badge tone="amber">{f.unpaidBillsCount} unpaid</Badge>
                    ) : (
                      <Badge tone="emerald">Settled</Badge>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                      <div className="text-slate-500">Outstanding</div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums text-amber-600">
                        {formatINR(f.outstanding)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                      <div className="text-slate-500">Repaid</div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums text-emerald-600">
                        {formatINR(f.totalRepaid)}
                      </div>
                    </div>
                  </div>

                  {f.oldestUnpaidDate && (
                    <div className="mt-2 text-xs text-slate-500">
                      Oldest unpaid bill: {formatDateIN(f.oldestUnpaidDate)}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <Link href={`/friends/${f.id}`}>
                    <Button size="sm" variant="outline">
                      <Users className="h-3.5 w-3.5" /> Open Ledger
                    </Button>
                  </Link>
                  {!data?.isReadOnly && !f.is_archived && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleArchive(f.id)}
                      title="Archive or remove friend"
                    >
                      <Archive className="h-3.5 w-3.5 text-slate-400" />
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
