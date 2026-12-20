"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Landmark, PiggyBank, Wallet } from "lucide-react";
import { addMoney, formatINR, todayIST } from "@/lib/money";
import { Button, Card, Input } from "@/components/ui/primitives";

export default function OnboardingPage() {
  const router = useRouter();
  const [openingDate, setOpeningDate] = useState(todayIST());
  const [displayName, setDisplayName] = useState("Vinit");
  const [bankBalance, setBankBalance] = useState("2498.84");
  const [walletBalance, setWalletBalance] = useState("281.00");
  const [piggyBalance, setPiggyBalance] = useState("2600.00");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const combined = addMoney(bankBalance || "0", walletBalance || "0", piggyBalance || "0");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          openingDate,
          displayName,
          bankBalance: Number(bankBalance),
          walletBalance: Number(walletBalance),
          piggyBalance: Number(piggyBalance),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Onboarding failed");
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initialize opening balances");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
      <Card className="w-full max-w-xl p-7">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">Opening Balance Snapshot</h1>
          <p className="mt-1 text-sm text-slate-500">
            Initialize your 3 actual money accounts. Opening balances are recorded as ledger snapshots — never counted as income or expenses. Google Pay / UPI operates as a payment channel on your Bank Account.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Owner Name
              </label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Effective Date (Asia/Kolkata)
              </label>
              <Input
                type="date"
                value={openingDate}
                onChange={(e) => setOpeningDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid gap-3">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <Landmark className="h-5 w-5 text-teal-600" />
              <div className="flex-1">
                <div className="text-sm font-medium">Bank Account (Google Pay / UPI)</div>
                <div className="text-xs text-slate-500">Suffix 0139 · JKSBL / JSBL</div>
              </div>
              <Input
                type="number"
                step="0.01"
                min="0"
                className="w-36 text-right tabular-nums"
                value={bankBalance}
                onChange={(e) => setBankBalance(e.target.value)}
                required
              />
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <Wallet className="h-5 w-5 text-amber-600" />
              <div className="flex-1">
                <div className="text-sm font-medium">Physical Wallet</div>
                <div className="text-xs text-slate-500">Cash carried on hand</div>
              </div>
              <Input
                type="number"
                step="0.01"
                min="0"
                className="w-36 text-right tabular-nums"
                value={walletBalance}
                onChange={(e) => setWalletBalance(e.target.value)}
                required
              />
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <PiggyBank className="h-5 w-5 text-emerald-600" />
              <div className="flex-1">
                <div className="text-sm font-medium">Piggy Bank</div>
                <div className="text-xs text-slate-500">Cash stored at home</div>
              </div>
              <Input
                type="number"
                step="0.01"
                min="0"
                className="w-36 text-right tabular-nums"
                value={piggyBalance}
                onChange={(e) => setPiggyBalance(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-teal-50 px-4 py-3 dark:bg-teal-950/50">
            <span className="text-sm font-medium text-teal-900 dark:text-teal-200">
              Combined Opening Balance
            </span>
            <span className="text-xl font-bold tabular-nums text-teal-800 dark:text-teal-300">
              {formatINR(combined)}
            </span>
          </div>

          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? "Recording Snapshot..." : "Confirm & Initialize Ledger"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
