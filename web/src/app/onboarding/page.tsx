"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Landmark, PiggyBank, Wallet } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, Input, Panel } from "@/components/ui/primitives";
import { addMoney, formatINR, todayIST } from "@/lib/money";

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
    <div className="flex min-h-screen flex-col justify-center bg-[var(--bg)] p-4 sm:p-6">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--brand)] text-xs font-bold text-white">
              FT
            </span>
            <span className="text-sm font-semibold">Finance Tracker 2.0</span>
          </div>
          <ThemeToggle />
        </div>

        <Panel className="p-6 sm:p-7">
          <div className="mb-5 border-b border-[var(--border)] pb-4">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
              Opening Balance Snapshot
            </h1>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Initialize your 3 actual money accounts. Opening balances are recorded as ledger equity snapshots — never counted as income or expenses. Google Pay / UPI operates strictly as a channel on your Bank Account.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-[var(--negative)]/30 bg-[var(--negative-soft)] px-3.5 py-2.5 text-xs text-[var(--negative)]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="owner-name" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Owner Name
                </label>
                <Input
                  id="owner-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor="opening-date" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Effective Date (Asia/Kolkata)
                </label>
                <Input
                  id="opening-date"
                  type="date"
                  value={openingDate}
                  onChange={(e) => setOpeningDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
              <div className="flex items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--brand)]">
                    <Landmark className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <label htmlFor="bank-bal" className="block text-sm font-medium text-[var(--ink)]">
                      Bank Account (Google Pay / UPI)
                    </label>
                    <div className="text-xs text-[var(--ink-muted)]">Suffix 0139 · JKSBL / JSBL</div>
                  </div>
                </div>
                <Input
                  id="bank-bal"
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-32 text-right font-mono-num"
                  value={bankBalance}
                  onChange={(e) => setBankBalance(e.target.value)}
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--warning)]">
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <label htmlFor="wallet-bal" className="block text-sm font-medium text-[var(--ink)]">
                      Physical Wallet
                    </label>
                    <div className="text-xs text-[var(--ink-muted)]">Cash carried in hand</div>
                  </div>
                </div>
                <Input
                  id="wallet-bal"
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-32 text-right font-mono-num"
                  value={walletBalance}
                  onChange={(e) => setWalletBalance(e.target.value)}
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--positive)]">
                    <PiggyBank className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <label htmlFor="piggy-bal" className="block text-sm font-medium text-[var(--ink)]">
                      Piggy Bank
                    </label>
                    <div className="text-xs text-[var(--ink-muted)]">Cash stored at home</div>
                  </div>
                </div>
                <Input
                  id="piggy-bal"
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-32 text-right font-mono-num"
                  value={piggyBalance}
                  onChange={(e) => setPiggyBalance(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[var(--brand)]/25 bg-[var(--brand-soft)] px-4 py-3">
              <span className="text-xs font-medium text-[var(--brand)]">
                Combined Opening Balance
              </span>
              <span className="font-mono-num text-lg font-semibold text-[var(--brand)]">
                {formatINR(combined)}
              </span>
            </div>

            <Button type="submit" className="w-full" size="lg" disabled={submitting}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Recording Snapshot…" : "Confirm & Initialize Ledger"}
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
