import type { SupabaseClient } from "@supabase/supabase-js";
import Decimal from "decimal.js";
import { addMoney, money, moneyStr, subMoney, todayIST } from "./money";

export interface AccountRow {
  id: string;
  name: string;
  slug: "bank" | "wallet" | "piggy_bank";
  account_type: "BANK" | "CASH_WALLET" | "PIGGY_BANK";
  institution: string | null;
  account_suffix: string | null;
  opening_balance: string;
  current_balance: string;
}

export interface DashboardSummary {
  profile: {
    id: string;
    display_name: string;
    onboarding_completed: boolean;
    opening_balance_date: string | null;
  } | null;
  accounts: AccountRow[];
  paymentMethods: Array<{ id: string; account_id: string; name: string; channel_type: string; is_default: boolean }>;
  categories: Array<{ id: string; name: string; kind: string; icon: string; color: string }>;
  people: Array<{ id: string; name: string; relationship: string }>;
  friends: FriendSummary[];
  totals: {
    combinedBalance: string;
    incomeThisMonth: string;
    personalSpendingThisMonth: string;
    familyFundedSpendingThisMonth: string;
    totalOutflowExpensesThisMonth: string;
    outstandingReceivables: string;
    repaymentsReceivedThisMonth: string;
    savingsRatePct: string;
  };
  monthlyTrend: Array<{
    month: string;
    income: string;
    personalSpending: string;
    familyFundedSpending: string;
  }>;
  categoryDistribution: Array<{
    categoryId: string;
    name: string;
    color: string;
    personalAmount: string;
    familyFundedAmount: string;
    totalAmount: string;
  }>;
  recentTransactions: Array<Record<string, unknown>>;
  upcomingRecurring: Array<Record<string, unknown>>;
  budgetsProgress: Array<{
    id: string;
    name: string;
    periodType: string;
    limitAmount: string;
    spentAmount: string;
    pct: number;
    warningThresholdPct: number;
    categoryName: string;
  }>;
  pendingSmsCount: number;
  pendingReconciliationDate: string | null;
  fetchedAt: string;
}

export interface FriendSummary {
  id: string;
  name: string;
  phone: string | null;
  upi_vpa: string | null;
  notes: string | null;
  is_archived: boolean;
  totalOwed: string;
  totalRepaid: string;
  totalWrittenOff: string;
  outstanding: string;
  unpaidBillsCount: number;
  oldestUnpaidDate: string | null;
}

function monthKeyIST(isoOrDate: string): string {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate.slice(0, 7);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${y}-${m}`;
}

export async function loadDashboardSummary(
  supabase: SupabaseClient,
  userId: string
): Promise<DashboardSummary> {
  const currentMonth = todayIST().slice(0, 7);
  const today = todayIST();

  const [
    profileRes,
    accountsRes,
    pmRes,
    catsRes,
    peopleRes,
    friendsRes,
    splitsRes,
    repaymentsRes,
    ledgerRes,
    txnsRes,
    recurringRes,
    smsRes,
    reconRes,
    budgetsRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase.from("accounts").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("payment_methods").select("*").eq("user_id", userId).order("name"),
    supabase.from("categories").select("*").eq("user_id", userId).order("name"),
    supabase.from("people").select("*").eq("user_id", userId).is("archived_at", null).order("name"),
    supabase.from("friends").select("*").eq("user_id", userId).order("name"),
    supabase
      .from("expense_splits")
      .select("*, shared_expenses(title, occurred_at)")
      .eq("user_id", userId)
      .neq("status", "REVERSED"),
    supabase.from("friend_repayments").select("*").eq("user_id", userId),
    supabase
      .from("ledger_entries")
      .select("id, transaction_id, entry_scope, delta_amount, occurred_at, friend_id")
      .eq("user_id", userId),
    supabase
      .from("transactions")
      .select("*, accounts!transactions_account_id_fkey(name, slug), categories(name, color), people(name), payment_methods(name)")
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false })
      .limit(200),
    supabase
      .from("recurring_payments")
      .select("*, accounts(name), categories(name)")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("next_due_date", { ascending: true })
      .limit(10),
    supabase
      .from("bank_sms_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("parse_status", "PENDING_CONFIRMATION"),
    supabase
      .from("reconciliation_sessions")
      .select("reconcile_date, status")
      .eq("user_id", userId)
      .eq("reconcile_date", today)
      .maybeSingle(),
    supabase
      .from("budgets")
      .select("id, name, category_id, period_type, limit_amount, warning_threshold_pct, categories(name)")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
  ]);

  const slugOrder: Record<string, number> = { bank: 0, wallet: 1, piggy_bank: 2 };
  const accounts = ((accountsRes.data ?? []) as AccountRow[]).sort(
    (a, b) => (slugOrder[a.slug] ?? 9) - (slugOrder[b.slug] ?? 9)
  );
  const categories = (catsRes.data ?? []) as Array<{ id: string; name: string; kind: string; icon: string; color: string }>;
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const combinedBalance = moneyStr(
    addMoney(...accounts.map((a) => a.current_balance))
  );

  // Compute monthly metrics directly from ledger_entries!
  let incomeThisMonth = new Decimal(0);
  let personalSpendingThisMonth = new Decimal(0);
  let familyFundedSpendingThisMonth = new Decimal(0);
  let outstandingReceivables = new Decimal(0);

  const monthlyMap = new Map<
    string,
    { income: Decimal; personal: Decimal; familyFunded: Decimal }
  >();

  for (const row of ledgerRes.data ?? []) {
    const scope = row.entry_scope as string;
    const delta = money(row.delta_amount);
    const mKey = monthKeyIST(row.occurred_at);

    if (!monthlyMap.has(mKey)) {
      monthlyMap.set(mKey, {
        income: new Decimal(0),
        personal: new Decimal(0),
        familyFunded: new Decimal(0),
      });
    }
    const bucket = monthlyMap.get(mKey)!;

    if (scope === "INCOME") {
      // INCOME ledger entries are negative credits; invert sign to positive income
      const inc = delta.neg();
      bucket.income = bucket.income.plus(inc);
      if (mKey === currentMonth) incomeThisMonth = incomeThisMonth.plus(inc);
    } else if (scope === "PERSONAL_EXPENSE") {
      bucket.personal = bucket.personal.plus(delta);
      if (mKey === currentMonth) personalSpendingThisMonth = personalSpendingThisMonth.plus(delta);
    } else if (scope === "FAMILY_FUNDED_EXPENSE") {
      bucket.familyFunded = bucket.familyFunded.plus(delta);
      if (mKey === currentMonth) familyFundedSpendingThisMonth = familyFundedSpendingThisMonth.plus(delta);
    } else if (scope === "FRIEND_RECEIVABLE") {
      outstandingReceivables = outstandingReceivables.plus(delta);
    }
  }

  // Clamp tiny negatives from refunds if needed display-wise, though keep true decimal
  let repaymentsReceivedThisMonth = new Decimal(0);
  for (const rep of repaymentsRes.data ?? []) {
    if (monthKeyIST(rep.received_at) === currentMonth) {
      repaymentsReceivedThisMonth = repaymentsReceivedThisMonth.plus(money(rep.amount));
    }
  }

  const savingsRatePct = incomeThisMonth.gt(0)
    ? incomeThisMonth
        .minus(personalSpendingThisMonth)
        .div(incomeThisMonth)
        .times(100)
        .toDecimalPlaces(1)
        .toFixed(1)
    : "0.0";

  // Category distribution for current month (posted transactions, separating personal vs family-funded)
  const catDistMap = new Map<
    string,
    { name: string; color: string; personal: Decimal; familyFunded: Decimal }
  >();

  for (const tx of txnsRes.data ?? []) {
    if (tx.status !== "POSTED") continue;
    if (monthKeyIST(tx.occurred_at) !== currentMonth) continue;
    const pers = money(tx.personal_expense_amount);
    const fam = money(tx.family_funded_amount);
    if (pers.lte(0) && fam.lte(0)) continue;

    const catId = (tx.category_id as string) ?? "uncategorized";
    const cat = catMap.get(catId);
    if (!catDistMap.has(catId)) {
      catDistMap.set(catId, {
        name: cat?.name ?? "Other",
        color: cat?.color ?? "#64748b",
        personal: new Decimal(0),
        familyFunded: new Decimal(0),
      });
    }
    const entry = catDistMap.get(catId)!;
    entry.personal = entry.personal.plus(pers);
    entry.familyFunded = entry.familyFunded.plus(fam);
  }

  const categoryDistribution = Array.from(catDistMap.entries())
    .map(([categoryId, v]) => ({
      categoryId,
      name: v.name,
      color: v.color,
      personalAmount: v.personal.toFixed(2),
      familyFundedAmount: v.familyFunded.toFixed(2),
      totalAmount: v.personal.plus(v.familyFunded).toFixed(2),
    }))
    .sort((a, b) => Number(b.totalAmount) - Number(a.totalAmount));

  // Friend summaries from expense_splits
  const splitByFriend = new Map<
    string,
    {
      owed: Decimal;
      paid: Decimal;
      writtenOff: Decimal;
      unpaidCount: number;
      oldestUnpaid: string | null;
    }
  >();

  for (const sp of splitsRes.data ?? []) {
    const fid = sp.friend_id as string;
    if (!splitByFriend.has(fid)) {
      splitByFriend.set(fid, {
        owed: new Decimal(0),
        paid: new Decimal(0),
        writtenOff: new Decimal(0),
        unpaidCount: 0,
        oldestUnpaid: null,
      });
    }
    const st = splitByFriend.get(fid)!;
    st.owed = st.owed.plus(money(sp.owed_amount));
    st.paid = st.paid.plus(money(sp.paid_amount));
    st.writtenOff = st.writtenOff.plus(money(sp.written_off_amount));

    if (sp.status === "UNPAID" || sp.status === "PARTIAL") {
      st.unpaidCount += 1;
      const occ = (sp.shared_expenses as { occurred_at?: string } | null)?.occurred_at ?? sp.created_at;
      if (!st.oldestUnpaid || new Date(occ) < new Date(st.oldestUnpaid)) {
        st.oldestUnpaid = occ;
      }
    }
  }

  const friends: FriendSummary[] = (friendsRes.data ?? []).map((f) => {
    const agg = splitByFriend.get(f.id) ?? {
      owed: new Decimal(0),
      paid: new Decimal(0),
      writtenOff: new Decimal(0),
      unpaidCount: 0,
      oldestUnpaid: null,
    };
    const outstanding = subMoney(agg.owed, agg.paid.plus(agg.writtenOff));
    return {
      id: f.id,
      name: f.name,
      phone: f.phone,
      upi_vpa: f.upi_vpa,
      notes: f.notes,
      is_archived: f.is_archived,
      totalOwed: agg.owed.toFixed(2),
      totalRepaid: agg.paid.toFixed(2),
      totalWrittenOff: agg.writtenOff.toFixed(2),
      outstanding: outstanding.toFixed(2),
      unpaidBillsCount: agg.unpaidCount,
      oldestUnpaidDate: agg.oldestUnpaid,
    };
  });

  const monthlyTrend = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([month, v]) => ({
      month,
      income: v.income.toFixed(2),
      personalSpending: v.personal.toFixed(2),
      familyFundedSpending: v.familyFunded.toFixed(2),
    }));

  const weekCutoffDate = (() => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 6);
    return d.toISOString().slice(0, 10);
  })();

  const budgetsProgress = (budgetsRes.data ?? []).map((b) => {
    let spent = new Decimal(0);
    for (const tx of txnsRes.data ?? []) {
      if (tx.status !== "POSTED") continue;
      const pers = money(tx.personal_expense_amount);
      if (pers.lte(0)) continue;
      if (b.category_id && tx.category_id !== b.category_id) continue;
      const eff = String(tx.effective_date ?? "");
      if (b.period_type === "MONTHLY" ? eff.startsWith(currentMonth) : eff >= weekCutoffDate) {
        spent = spent.plus(pers);
      }
    }
    const limit = money(b.limit_amount);
    const pct = limit.gt(0) ? Math.min(100, Math.round(spent.div(limit).times(100).toNumber())) : 0;
    const cat = b.categories as { name?: string } | null;
    return {
      id: b.id as string,
      name: b.name as string,
      periodType: b.period_type as string,
      limitAmount: limit.toFixed(2),
      spentAmount: spent.toFixed(2),
      pct,
      warningThresholdPct: Number(b.warning_threshold_pct ?? 80),
      categoryName: cat?.name ?? "All personal",
    };
  });

  return {
    profile: profileRes.data ?? null,
    accounts,
    paymentMethods: (pmRes.data ?? []) as DashboardSummary["paymentMethods"],
    categories,
    people: (peopleRes.data ?? []) as DashboardSummary["people"],
    friends,
    totals: {
      combinedBalance,
      incomeThisMonth: incomeThisMonth.toFixed(2),
      personalSpendingThisMonth: personalSpendingThisMonth.toFixed(2),
      familyFundedSpendingThisMonth: familyFundedSpendingThisMonth.toFixed(2),
      totalOutflowExpensesThisMonth: personalSpendingThisMonth
        .plus(familyFundedSpendingThisMonth)
        .toFixed(2),
      outstandingReceivables: outstandingReceivables.toFixed(2),
      repaymentsReceivedThisMonth: repaymentsReceivedThisMonth.toFixed(2),
      savingsRatePct,
    },
    monthlyTrend,
    categoryDistribution,
    recentTransactions: (txnsRes.data ?? []).slice(0, 12),
    upcomingRecurring: recurringRes.data ?? [],
    budgetsProgress,
    pendingSmsCount: smsRes.count ?? 0,
    pendingReconciliationDate:
      reconRes.data?.status === "COMPLETED" ? null : today,
    fetchedAt: new Date().toISOString(),
  };
}
