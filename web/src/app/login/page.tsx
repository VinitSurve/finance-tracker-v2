"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, Input, Panel } from "@/components/ui/primitives";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("Vinit");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    try {
      const supabase = createClient();
      if (mode === "signin") {
        const { error: signErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signErr) throw signErr;
        router.replace("/");
        router.refresh();
      } else {
        const { data, error: upErr } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName } },
        });
        if (upErr) throw upErr;
        if (data.session) {
          router.replace("/onboarding");
        } else {
          setInfo("Check your inbox to confirm your account, then sign in.");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[var(--bg)] p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-md items-center justify-between pt-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--brand)] text-xs font-bold text-white">
            FT
          </span>
          <span className="text-sm font-semibold tracking-tight">Finance Tracker 2.0</span>
        </div>
        <ThemeToggle />
      </div>

      <main className="mx-auto my-8 w-full max-w-md">
        <Panel className="p-6 sm:p-7">
          <div className="mb-5">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
              {mode === "signin" ? "Sign in to your ledger" : "Create your personal ledger"}
            </h1>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Double-entry INR tracking across Bank (GPay / UPI), Physical Wallet & Piggy Bank.
            </p>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1">
            <button
              type="button"
              onClick={() => setMode("signin")}
              className={`h-8 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === "signin"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("signup")}
              className={`h-8 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === "signup"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-[var(--negative)]/30 bg-[var(--negative-soft)] px-3.5 py-2.5 text-xs text-[var(--negative)]"
            >
              {error}
            </div>
          )}
          {info && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-[var(--brand)]/30 bg-[var(--brand-soft)] px-3.5 py-2.5 text-xs text-[var(--brand)]"
            >
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label htmlFor="displayName" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Display Name
                </label>
                <Input
                  id="displayName"
                  name="displayName"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  spellCheck={false}
                  className="pl-9"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  className="pl-9"
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {loading ? "Authenticating…" : mode === "signin" ? "Sign In" : "Create Account"}
            </Button>
          </form>

          <div className="mt-5 flex items-center gap-2 border-t border-[var(--border)] pt-4 text-[11px] text-[var(--ink-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--positive)]" aria-hidden="true" />
            <span>Protected by Supabase Row-Level Security & immutable ledger triggers.</span>
          </div>
        </Panel>
      </main>

      <footer className="text-center text-[11px] text-[var(--ink-muted)]">
        INR (₹) · Asia/Kolkata · Ledger Precision
      </footer>
    </div>
  );
}
