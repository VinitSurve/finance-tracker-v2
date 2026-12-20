import { NextRequest, NextResponse } from "next/server";
import Decimal from "decimal.js";
import { money } from "@/lib/money";
import { requireAuth, safeErrorResponse } from "@/lib/security";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const sp = req.nextUrl.searchParams;
    const from = sp.get("from");
    const to = sp.get("to");

    let txnQuery = auth.supabase
      .from("transactions")
      .select("*, accounts!transactions_account_id_fkey(name,slug), categories(name,color)")
      .eq("user_id", auth.user.id)
      .eq("status", "POSTED")
      .order("occurred_at", { ascending: true });

    if (from) txnQuery = txnQuery.gte("effective_date", from);
    if (to) txnQuery = txnQuery.lte("effective_date", to);

    const [txnsRes, ledgerRes] = await Promise.all([
      txnQuery,
      auth.supabase
        .from("ledger_entries")
        .select("entry_scope, delta_amount, occurred_at, account_id")
        .eq("user_id", auth.user.id),
    ]);

    if (txnsRes.error) return safeErrorResponse(txnsRes.error, "Failed to load analytics");

    const dailyMap = new Map<string, { personal: Decimal; familyFunded: Decimal; income: Decimal }>();
    const merchantMap = new Map<string, Decimal>();
    const categoryMap = new Map<string, { name: string; color: string; personal: Decimal; familyFunded: Decimal }>();

    for (const tx of txnsRes.data ?? []) {
      const dateKey = tx.effective_date as string;
      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, {
          personal: new Decimal(0),
          familyFunded: new Decimal(0),
          income: new Decimal(0),
        });
      }
      const d = dailyMap.get(dateKey)!;
      if (tx.txn_type === "INCOME") d.income = d.income.plus(money(tx.amount));
      if (tx.txn_type === "REFUND") {
        d.personal = d.personal.minus(money(tx.amount));
      } else {
        d.personal = d.personal.plus(money(tx.personal_expense_amount));
        d.familyFunded = d.familyFunded.plus(money(tx.family_funded_amount));
      }

      const merch = (tx.merchant as string | null) || (tx.description as string);
      if (money(tx.personal_expense_amount).gt(0) || money(tx.family_funded_amount).gt(0)) {
        const spent = money(tx.personal_expense_amount).plus(money(tx.family_funded_amount));
        merchantMap.set(merch, (merchantMap.get(merch) ?? new Decimal(0)).plus(spent));
      }

      const catObj = tx.categories as { name?: string; color?: string } | null;
      const catName = catObj?.name ?? "Other";
      if (money(tx.personal_expense_amount).gt(0) || money(tx.family_funded_amount).gt(0)) {
        if (!categoryMap.has(catName)) {
          categoryMap.set(catName, {
            name: catName,
            color: catObj?.color ?? "#64748b",
            personal: new Decimal(0),
            familyFunded: new Decimal(0),
          });
        }
        const c = categoryMap.get(catName)!;
        c.personal = c.personal.plus(money(tx.personal_expense_amount));
        c.familyFunded = c.familyFunded.plus(money(tx.family_funded_amount));
      }
    }

    // Ledger totals reconciliation
    let ledgerIncome = new Decimal(0);
    let ledgerPersonal = new Decimal(0);
    let ledgerFamily = new Decimal(0);
    let ledgerReceivable = new Decimal(0);
    let ledgerWriteoff = new Decimal(0);

    for (const le of ledgerRes.data ?? []) {
      const delta = money(le.delta_amount);
      if (le.entry_scope === "INCOME") ledgerIncome = ledgerIncome.plus(delta.neg());
      else if (le.entry_scope === "PERSONAL_EXPENSE") ledgerPersonal = ledgerPersonal.plus(delta);
      else if (le.entry_scope === "FAMILY_FUNDED_EXPENSE") ledgerFamily = ledgerFamily.plus(delta);
      else if (le.entry_scope === "FRIEND_RECEIVABLE") ledgerReceivable = ledgerReceivable.plus(delta);
      else if (le.entry_scope === "DEBT_WRITEOFF") ledgerWriteoff = ledgerWriteoff.plus(delta);
    }

    const daily = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({
        date,
        personal: v.personal.toFixed(2),
        familyFunded: v.familyFunded.toFixed(2),
        income: v.income.toFixed(2),
      }));

    const topMerchants = Array.from(merchantMap.entries())
      .sort((a, b) => b[1].comparedTo(a[1]))
      .slice(0, 10)
      .map(([merchant, total]) => ({ merchant, total: total.toFixed(2) }));

    const categories = Array.from(categoryMap.values())
      .sort((a, b) => b.personal.plus(b.familyFunded).comparedTo(a.personal.plus(a.familyFunded)))
      .map((c) => ({
        name: c.name,
        color: c.color,
        personal: c.personal.toFixed(2),
        familyFunded: c.familyFunded.toFixed(2),
        total: c.personal.plus(c.familyFunded).toFixed(2),
      }));

    return NextResponse.json({
      daily,
      topMerchants,
      categories,
      ledgerTotals: {
        income: ledgerIncome.toFixed(2),
        personalSpending: ledgerPersonal.toFixed(2),
        familyFundedSpending: ledgerFamily.toFixed(2),
        outstandingReceivables: ledgerReceivable.toFixed(2),
        writtenOffDebt: ledgerWriteoff.toFixed(2),
      },
      transactionsCount: (txnsRes.data ?? []).length,
    });
  } catch (err) {
    return safeErrorResponse(err, "Failed to compute analytics");
  }
}
