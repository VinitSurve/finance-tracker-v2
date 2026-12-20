"use client";

import React, { useState } from "react";
import { HeartHandshake, UserPlus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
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
          <Card className="border-teal-300 bg-teal-50 py-3 text-sm text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
            {msg}
          </Card>
        )}

        {!data?.isReadOnly && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <div className="mb-3 flex items-center gap-2 font-semibold">
                <HeartHandshake className="h-4 w-4 text-blue-600" />
                Record Contribution or Family-Funded Purchase
              </div>
              <form onSubmit={postFamilyEntry} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select value={selectedPerson} onChange={(e) => setPersonId(e.target.value)}>
                    {(data?.people ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.relationship})
                      </option>
                    ))}
                  </Select>
                  <Select value={role} onChange={(e) => setRole(e.target.value as "CONTRIBUTION" | "PURCHASE")}>
                    <option value="CONTRIBUTION">Money Received (+Account)</option>
                    <option value="PURCHASE">Purchase Paid (-Account)</option>
                  </Select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select value={selectedAccount} onChange={(e) => setAccountId(e.target.value)}>
                    {(data?.accounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="Amount (₹)"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
                <Input
                  placeholder="Description (e.g. Milk via GPay / Cash from Mother)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
                <Button type="submit">Post Family Entry</Button>
              </form>
            </Card>

            <Card>
              <div className="mb-3 flex items-center gap-2 font-semibold">
                <UserPlus className="h-4 w-4 text-teal-600" />
                Add Custom Person
              </div>
              <form onSubmit={addPerson} className="space-y-3">
                <Input
                  placeholder="Name (e.g. Uncle, Sister)"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  required
                />
                <Select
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
            </Card>
          </div>
        )}

        <Card>
          <h2 className="mb-3 font-semibold">Family Funding Activity</h2>
          {familyTxns.length === 0 ? (
            <p className="text-sm text-slate-500">No family-funded movements recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {familyTxns.map((tx) => {
                const meta = tx.metadata as { funding_role?: string } | null;
                return (
                  <div key={String(tx.id)} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <div className="font-medium">{String(tx.description)}</div>
                      <div className="text-xs text-slate-500">
                        {formatDateIN(String(tx.effective_date))} ·{" "}
                        {(tx.people as { name?: string } | null)?.name ?? "Family"} ·{" "}
                        {(tx.accounts as { name?: string } | null)?.name ?? ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={meta?.funding_role === "CONTRIBUTION" ? "emerald" : "blue"}>
                        {meta?.funding_role ?? "FUNDED"}
                      </Badge>
                      <span className="font-semibold tabular-nums">{formatINR(String(tx.amount))}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
