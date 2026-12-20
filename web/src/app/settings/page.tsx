"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ShieldCheck, Smartphone } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader } from "@/components/ui/primitives";
import { useFinanceData } from "@/lib/use-finance-data";

export default function SettingsPage() {
  const { data: dash, isOffline, cachedAt, refresh } = useFinanceData();
  const [displayName, setDisplayName] = useState("");
  const [dailyRecon, setDailyRecon] = useState(true);
  const [smsPrompt, setSmsPrompt] = useState(true);
  const [budgetAlerts, setBudgetAlerts] = useState(true);
  const [recurringRem, setRecurringRem] = useState(true);
  const [integrity, setIntegrity] = useState<{
    is_balanced: boolean;
    unbalanced_transactions: unknown[];
    account_mismatches: unknown[];
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json) return;
        setDisplayName(json.profile?.display_name ?? "");
        if (json.preferences) {
          setDailyRecon(Boolean(json.preferences.daily_reconciliation_enabled));
          setSmsPrompt(Boolean(json.preferences.sms_auto_prompt_enabled));
          setBudgetAlerts(Boolean(json.preferences.budget_alerts_enabled));
          setRecurringRem(Boolean(json.preferences.recurring_reminders_enabled));
        }
        setIntegrity(json.ledgerIntegrity ?? null);
      });
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        dailyReconciliationEnabled: dailyRecon,
        smsAutoPromptEnabled: smsPrompt,
        budgetAlertsEnabled: budgetAlerts,
        recurringRemindersEnabled: recurringRem,
      }),
    });
    if (res.ok) {
      setMsg("Settings saved.");
      await refresh();
    }
  }

  return (
    <AppShell
      title="Settings, PWA & Security"
      subtitle="Preferences, double-entry integrity check, PWA install guide & Android companion"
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

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel className="p-5">
            <SectionHeader title="Profile & Notification Preferences" />
            <form onSubmit={saveSettings} className="space-y-3 text-sm">
              <div>
                <label htmlFor="pref-name" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Display Name
                </label>
                <Input
                  id="pref-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={dash?.isReadOnly}
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dailyRecon}
                  onChange={(e) => setDailyRecon(e.target.checked)}
                  disabled={dash?.isReadOnly}
                />
                Daily 8:15 PM IST reconciliation reminder
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsPrompt}
                  onChange={(e) => setSmsPrompt(e.target.checked)}
                  disabled={dash?.isReadOnly}
                />
                Android bank SMS classification prompts
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={budgetAlerts}
                  onChange={(e) => setBudgetAlerts(e.target.checked)}
                  disabled={dash?.isReadOnly}
                />
                Budget threshold alerts
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recurringRem}
                  onChange={(e) => setRecurringRem(e.target.checked)}
                  disabled={dash?.isReadOnly}
                />
                Recurring bill reminders
              </label>
              {!dash?.isReadOnly && <Button type="submit">Save Preferences</Button>}
            </form>
          </Panel>

          <Panel className="p-5">
            <SectionHeader
              title="Ledger Integrity & Security Status"
              action={<ShieldCheck className="h-4 w-4 text-[var(--positive)]" aria-hidden="true" />}
            />
            {integrity ? (
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[var(--positive)]" aria-hidden="true" />
                  <span>Double-Entry Ledger Status:</span>
                  <Badge tone={integrity.is_balanced ? "emerald" : "rose"}>
                    {integrity.is_balanced ? "BALANCED (0 mismatches)" : "MISMATCH DETECTED"}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                  Supabase Row-Level Security (RLS), append-only ledger triggers, and mobile-PWA read-only database policies are active. Secret keys remain strictly server-side.
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--ink-muted)]">Checking ledger integrity…</p>
            )}
          </Panel>
        </div>

        <Panel className="p-5">
          <SectionHeader
            title="Mobile PWA & Native Android Companion"
            action={<Smartphone className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
          />
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="font-semibold text-[var(--ink)]">Mobile PWA Installation</div>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-[var(--ink-secondary)]">
                <li>Open this site in Chrome (Android) or Safari (iOS).</li>
                <li>Tap <strong>Add to Home Screen</strong> or <strong>Install App</strong>.</li>
                <li>Offline mode caches your latest dashboard snapshot with sync timestamps.</li>
                <li>Mobile browser/PWA sessions are strictly read-only at both API and PostgreSQL layers.</li>
              </ol>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="font-semibold text-[var(--ink)]">Native Kotlin Android Companion</div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[var(--ink-secondary)]">
                <li>Receives bank SMS notifications locally via BroadcastReceiver (not default SMS app).</li>
                <li>Provides explicit Share / Paste SMS Import fallback if OS restricts SMS permissions.</li>
                <li>Queues pending confirmations offline in SQLite and syncs idempotently to Supabase.</li>
                <li>Schedules daily 8:15 PM Asia/Kolkata reconciliation check-ins via WorkManager.</li>
              </ul>
            </div>
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}
