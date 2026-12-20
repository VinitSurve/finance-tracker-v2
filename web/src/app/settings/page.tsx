"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ShieldCheck, Smartphone } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { useFinanceData } from "@/lib/use-finance-data";

export default function SettingsPage() {
  const { data: dash, isOffline, cachedAt, refresh } = useFinanceData();
  const [displayName, setDisplayName] = useState("");
  const [dailyRecon, setDailyRecon] = useState(true);
  const [smsPrompt, setSmsPrompt] = useState(true);
  const [budgetAlerts, setBudgetAlerts] = useState(true);
  const [recurringRem, setRecurringRem] = useState(true);
  const [integrity, setIntegrity] = useState<{ is_balanced: boolean; unbalanced_transactions: unknown[]; account_mismatches: unknown[] } | null>(null);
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
      subtitle="Preferences, ledger integrity check, PWA install instructions & Android companion"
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

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 font-semibold">Profile & Notification Preferences</h2>
            <form onSubmit={saveSettings} className="space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Display Name</label>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={dash?.isReadOnly}
                />
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={dailyRecon}
                  onChange={(e) => setDailyRecon(e.target.checked)}
                  disabled={dash?.isReadOnly}
                />
                Daily 8:15 PM IST reconciliation reminder
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={smsPrompt}
                  onChange={(e) => setSmsPrompt(e.target.checked)}
                  disabled={dash?.isReadOnly}
                />
                Android bank SMS classification prompts
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={budgetAlerts}
                  onChange={(e) => setBudgetAlerts(e.target.checked)}
                  disabled={dash?.isReadOnly}
                />
                Budget threshold alerts
              </label>
              <label className="flex items-center gap-2">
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
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              Ledger Integrity & Security Status
            </div>
            {integrity ? (
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>Double-Entry Ledger Status:</span>
                  <Badge tone={integrity.is_balanced ? "emerald" : "rose"}>
                    {integrity.is_balanced ? "BALANCED (0 mismatches)" : "MISMATCH DETECTED"}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500">
                  Supabase Row-Level Security (RLS), immutable ledger triggers, and mobile-PWA read-only database policies are active. Secret keys are strictly server-only.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Checking ledger integrity...</p>
            )}
          </Card>
        </div>

        <Card>
          <div className="mb-3 flex items-center gap-2 font-semibold">
            <Smartphone className="h-4 w-4 text-teal-600" />
            Install as Mobile PWA (Read-Only Dashboard) & Android Companion
          </div>
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="font-semibold">Mobile PWA Installation</div>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-300">
                <li>Open this site in Chrome (Android) or Safari (iOS).</li>
                <li>Tap <strong>Add to Home Screen</strong> / <strong>Install App</strong>.</li>
                <li>Offline mode caches your latest dashboard snapshot with sync timestamps.</li>
                <li>Mobile browser/PWA sessions are strictly read-only at both API and PostgreSQL layers.</li>
              </ol>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="font-semibold">Native Kotlin Android Companion</div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-300">
                <li>Receives bank SMS notifications locally via BroadcastReceiver (not default SMS app).</li>
                <li>Also provides explicit SMS Share/Paste fallback if OS restricts SMS permissions.</li>
                <li>Queues pending confirmations offline in Room and syncs idempotently to Supabase.</li>
                <li>Schedules daily 8:15 PM Asia/Kolkata reconciliation check-ins via WorkManager.</li>
              </ul>
            </div>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
