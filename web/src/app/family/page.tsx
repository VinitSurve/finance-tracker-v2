"use client";

import React, { useState } from "react";
import { HeartHandshake, UserPlus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Input, Panel, SectionHeader, Select } from "@/components/ui/primitives";
import { formatDateIN, formatINR } from "@/lib/money";
import { useFinanceData } from "@/lib/use-finance-data";

export default function FamilyPage() {
  const { data, isOffline, cachedAt, refresh } = useFinanceData();
  const [personName, setPersonName] = useState("");
  const [relationship, setRelationship] = useState<"MOTHER" | "FATHER" | "BROTHER" | "FAMILY" | "OTHER">("FAMILY");
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState<"CONTRIBUTION" | "PURCHASE">("CONTRIBUTION");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const selectedPerson = personId || data?.people[0]?.id || "";
  const selectedAccount = accountId || data?.accounts[role === "CONTRIBUTION" ? 1 : 0]?.id || "";

  async function addPerson(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: personName, relationship }),
    });
    if (res.ok) {
      setPersonName("");
      setMsg("Family member / contact added.");
      await refresh();
    }
  }

  async function postFamilyEntry(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        txnType: "FUNDED_PURCHASE",
        accountId: selectedAccount,
        amount: Number(amount),
        description: description || (role === "CONTRIBUTION" ? "Family cash contribution" : "Family-funded purchase"),
        fundedByPersonId: selectedPerson,
        fundingRole: role,
        idempotencyKey: `fam-${role}-${Date.now()}`,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.error || "Failed");
      return;
    }
    setAmount("");
    setDescription("");
    setMsg("Recorded cleanly without distorting personal spending or income.");
    await refresh();
  }

  const familyTxns = (data?.recentTransactions ?? []).filter(
    (t) => t.txn_type === "FUNDED_PURCHASE"
  );

  return (
    <AppShell
      title="Family Contributions & Funded Purchases"
      subtitle="Separate money received from family and purchases paid on their behalf"
      isReadOnly={data?.isReadOnly}
      isOffline={isOffline}
      cachedAt={cachedAt}
      pendingSmsCount={data?.pendingSmsCount ?? 0}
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

        {!data?.isReadOnly && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel className="p-5">
              <SectionHeader
                title="Record Contribution or Funded Purchase"
                action={<HeartHandshake className="h-4 w-4 text-[var(--transfer)]" aria-hidden="true" />}
              />
              <form onSubmit={postFamilyEntry} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select aria-label="Person" value={selectedPerson} onChange={(e) => setPersonId(e.target.value)}>
                    {(data?.people ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.relationship})
                      </option>
                    ))}
                  </Select>
                  <Select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as "CONTRIBUTION" | "PURCHASE")}>
                    <option value="CONTRIBUTION">Money Received (+Account)</option>
                    <option value="PURCHASE">Purchase Paid (-Account)</option>
                  </Select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select aria-label="Account" value={selectedAccount} onChange={(e) => setAccountId(e.target.value)}>
                    {(data?.accounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                  <Input
                    aria-label="Amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="font-mono-num"
                    placeholder="Amount (₹)"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
                <Input
                  aria-label="Description"
                  placeholder="Description (e.g. Milk via GPay / Cash from Mother)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
                <Button type="submit">Post Family Entry</Button>
              </form>
            </Panel>

            <Panel className="p-5">
              <SectionHeader
                title="Add Custom Person"
                action={<UserPlus className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />}
              />
              <form onSubmit={addPerson} className="space-y-3">
                <Input
                  aria-label="Person name"
                  placeholder="Name (e.g. Uncle, Sister)"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  required
                />
                <Select
                  aria-label="Relationship"
                  value={relationship}
                  onChange={(e) =>
                    setRelationship(
                      e.target.value as "MOTHER" | "FATHER" | "BROTHER" | "FAMILY" | "OTHER"
                    )
                  }
                >
                  <option value="FAMILY">Family</option>
                  <option value="MOTHER">Mother</option>
                  <option value="FATHER">Father</option>
                  <option value="BROTHER">Brother</option>
                  <option value="OTHER">Other</option>
                </Select>
                <Button type="submit" variant="outline">
                  Add Person
                </Button>
              </form>
            </Panel>
          </div>
        )}

        <Panel className="overflow-hidden">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--ink)]">Family Funding Activity</h2>
          </div>
          {familyTxns.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
              No family-funded movements recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {familyTxns.map((tx) => {
                const meta = tx.metadata as { funding_role?: string } | null;
                return (
                  <div key={String(tx.id)} className="flex items-center justify-between px-5 py-3 text-sm">
                    <div>
                      <div className="font-medium text-[var(--ink)]">{String(tx.description)}</div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {formatDateIN(String(tx.effective_date))} ·{" "}
                        {(tx.people as { name?: string } | null)?.name ?? "Family"} ·{" "}
                        {(tx.accounts as { name?: string } | null)?.name ?? ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Badge tone={meta?.funding_role === "CONTRIBUTION" ? "emerald" : "blue"}>
                        {meta?.funding_role === "CONTRIBUTION" ? "Contribution" : "Funded Purchase"}
                      </Badge>
                      <span className="font-mono-num font-semibold text-[var(--ink)]">
                        {formatINR(String(tx.amount))}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
