import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMoney, moneyStr } from "../money";
import { parseBankSms } from "../sms-parser";

function loadEnvLocal(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    out[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return out;
}

const env = loadEnvLocal();
const SUPABASE_URL = process.env.SUPABASE_URL ?? env.SUPABASE_URL ?? "";
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_PUBLISHABLE_KEY ?? "";
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SECRET_KEY ?? "";

const hasLiveSupabase = Boolean(
  SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && SUPABASE_SECRET_KEY
);

describe.skipIf(!hasLiveSupabase)(
  "Supabase Live Accounting, RLS & Acceptance Suite (A–P)",
  () => {
    let admin: SupabaseClient;
    let userAId = "";
    let userBId = "";
    let userAAccessToken = "";
    let clientA: SupabaseClient;
    let clientB: SupabaseClient;
    let anonClient: SupabaseClient;

    const emailA = `ft_test_a_${Date.now()}@example.com`;
    const emailB = `ft_test_b_${Date.now()}@example.com`;
    const password = "TestPassword!2026#FT";

    beforeAll(async () => {
      admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const resA = await admin.auth.admin.createUser({
        email: emailA,
        password,
        email_confirm: true,
        user_metadata: { display_name: "Test Owner A" },
      });
      if (resA.error || !resA.data.user) {
        throw new Error(`Failed creating user A: ${resA.error?.message}`);
      }
      userAId = resA.data.user.id;

      const resB = await admin.auth.admin.createUser({
        email: emailB,
        password,
        email_confirm: true,
        user_metadata: { display_name: "Test User B" },
      });
      if (resB.error || !resB.data.user) {
        throw new Error(`Failed creating user B: ${resB.error?.message}`);
      }
      userBId = resB.data.user.id;

      anonClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      clientA = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const signInA = await clientA.auth.signInWithPassword({
        email: emailA,
        password,
      });
      if (signInA.error || !signInA.data.session) {
        throw new Error(`Sign-in A failed: ${signInA.error?.message}`);
      }
      userAAccessToken = signInA.data.session.access_token;

      clientB = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const signInB = await clientB.auth.signInWithPassword({
        email: emailB,
        password,
      });
      if (signInB.error) {
        throw new Error(`Sign-in B failed: ${signInB.error.message}`);
      }
    });

    afterAll(async () => {
      if (admin) {
        if (userAId) await admin.auth.admin.deleteUser(userAId);
        if (userBId) await admin.auth.admin.deleteUser(userBId);
      }
    });

    it("enforces unauthenticated rejection, owner isolation, ledger immutability, and mobile PWA read-only DB policy", async () => {
      // Unauthenticated cannot access accounts
      const unauthRes = await anonClient.from("accounts").select("*");
      expect(unauthRes.data ?? []).toHaveLength(0);

      // Initialize A
      const initRes = await clientA.rpc("rpc_initialize_onboarding", {
        p_opening_date: "2026-12-19",
        p_bank_balance: 2498.84,
        p_wallet_balance: 281.0,
        p_piggy_balance: 2600.0,
        p_display_name: "Vinit Test",
      });
      expect(initRes.error).toBeNull();
      expect(Number(initRes.data.total_opening_balance)).toBe(5379.84);

      // Duplicate initialization must fail
      const dupInit = await clientA.rpc("rpc_initialize_onboarding", {
        p_opening_date: "2026-12-19",
        p_bank_balance: 2498.84,
        p_wallet_balance: 281.0,
        p_piggy_balance: 2600.0,
      });
      expect(dupInit.error).not.toBeNull();

      // User B cannot see User A's accounts or ledger
      const crossAcct = await clientB.from("accounts").select("*");
      expect(crossAcct.data ?? []).toHaveLength(0);
      const crossLedger = await clientB.from("ledger_entries").select("*");
      expect(crossLedger.data ?? []).toHaveLength(0);

      // Direct balance overwrite must fail via guard trigger
      const { data: accts } = await clientA.from("accounts").select("*");
      const bank = accts!.find((a) => a.slug === "bank")!;
      const tamperRes = await clientA
        .from("accounts")
        .update({ current_balance: 999999 })
        .eq("id", bank.id);
      expect(tamperRes.error).not.toBeNull();

      // Ledger entry mutation must fail via immutability trigger
      const { data: ledgerRows } = await clientA
        .from("ledger_entries")
        .select("*")
        .limit(1);
      const updateLedger = await clientA
        .from("ledger_entries")
        .update({ delta_amount: 1 })
        .eq("id", ledgerRows![0].id);
      expect(updateLedger.error).not.toBeNull();

      // Mobile browser / PWA client must be blocked at DB level
      const mobileClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
        global: {
          headers: {
            Authorization: `Bearer ${userAAccessToken}`,
            "x-ft-client-channel": "mobile-pwa",
          },
        },
      });
      const mobileWrite = await mobileClient.rpc("rpc_post_transaction", {
        p_txn_type: "EXPENSE",
        p_amount: 10,
        p_account_id: bank.id,
        p_description: "Should fail on mobile PWA",
      });
      expect(mobileWrite.error).not.toBeNull();

      // Native Android companion client IS allowed
      const androidClient = createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY,
        {
          auth: { autoRefreshToken: false, persistSession: false },
          global: {
            headers: {
              Authorization: `Bearer ${userAAccessToken}`,
              "x-ft-client-channel": "android-companion",
              "User-Agent": "FinanceTrackerAndroid/2.0",
            },
          },
        }
      );
      const androidFriend = await androidClient
        .from("friends")
        .insert({ user_id: userAId, name: "Temp Check Friend" })
        .select()
        .single();
      expect(androidFriend.error).toBeNull();
      await clientA
        .from("friends")
        .delete()
        .eq("id", androidFriend.data.id);
    });

    it("executes acceptance scenarios A through P with balanced ledger invariants", async () => {
      const { data: accounts } = await clientA.from("accounts").select("*");
      const bank = accounts!.find((a) => a.slug === "bank")!;
      const wallet = accounts!.find((a) => a.slug === "wallet")!;
      const piggy = accounts!.find((a) => a.slug === "piggy_bank")!;

      const { data: people } = await clientA.from("people").select("*");
      const mother = people!.find((p) => p.relationship === "MOTHER")!;
      const brother = people!.find((p) => p.relationship === "BROTHER")!;

      const { data: categories } = await clientA.from("categories").select("*");
      const groceries = categories!.find((c) => c.name === "Groceries")!;
      const food = categories!.find((c) => c.name === "Food")!;

      const getBalances = async () => {
        const { data } = await clientA.from("accounts").select("slug,current_balance");
        const map = Object.fromEntries(data!.map((a) => [a.slug, moneyStr(a.current_balance)]));
        const total = moneyStr(addMoney(map.bank, map.wallet, map.piggy_bank));
        return { ...map, total };
      };

      // A. Opening balances verified
      expect(await getBalances()).toEqual({
        bank: "2498.84",
        wallet: "281.00",
        piggy_bank: "2600.00",
        total: "5379.84",
      });

      // B. Mom gives ₹60 cash -> Wallet +60
      const momCash = await clientA.rpc("rpc_post_transaction", {
        p_txn_type: "FUNDED_PURCHASE",
        p_amount: 60.0,
        p_account_id: wallet.id,
        p_description: "Cash received from Mother for milk",
        p_funded_by_person_id: mother.id,
        p_funding_role: "CONTRIBUTION",
        p_idempotency_key: "test-b-mom-cash",
      });
      expect(momCash.error).toBeNull();
      expect(await getBalances()).toEqual({
        bank: "2498.84",
        wallet: "341.00",
        piggy_bank: "2600.00",
        total: "5439.84",
      });

      // C. Pay ₹60 milk using GPay (Bank -60, Family-funded +60, linked to Mom's contribution)
      const milkPurchase = await clientA.rpc("rpc_post_transaction", {
        p_txn_type: "FUNDED_PURCHASE",
        p_amount: 60.0,
        p_account_id: bank.id,
        p_description: "Milk",
        p_category_id: groceries.id,
        p_funded_by_person_id: mother.id,
        p_funding_role: "PURCHASE",
        p_linked_transaction_id: momCash.data.transaction_id,
        p_idempotency_key: "test-c-milk",
      });
      expect(milkPurchase.error).toBeNull();
      expect(await getBalances()).toEqual({
        bank: "2438.84",
        wallet: "341.00",
        piggy_bank: "2600.00",
        total: "5379.84",
      });

      // Verify funding allocation was created
      const { data: allocs } = await clientA
        .from("funding_allocations")
        .select("*")
        .eq("purchase_transaction_id", milkPurchase.data.transaction_id);
      expect(allocs).toHaveLength(1);
      expect(moneyStr(allocs![0].amount)).toBe("60.00");

      // D & E. Brother gives ₹500 cash & User sends ₹500 via GPay (CASH_UPI_EXCHANGE)
      const exchange = await clientA.rpc("rpc_post_transaction", {
        p_txn_type: "CASH_UPI_EXCHANGE",
        p_amount: 500.0,
        p_account_id: wallet.id,
        p_counterparty_account_id: bank.id,
        p_description: "Cash-to-UPI exchange with Brother",
        p_funded_by_person_id: brother.id,
        p_idempotency_key: "test-de-exchange",
      });
      expect(exchange.error).toBeNull();
      expect(await getBalances()).toEqual({
        bank: "1938.84",
        wallet: "841.00",
        piggy_bank: "2600.00",
        total: "5379.84",
      });

      // F. Transfer ₹1,000 from Wallet to Piggy Bank (give wallet ₹500 external income first or check direct transfer;
      // let's check: test F says Transfer ₹1,000 from Wallet to Piggy Bank -> both account movements balance, total unchanged)
      const xfer = await clientA.rpc("rpc_post_transaction", {
        p_txn_type: "INTERNAL_TRANSFER",
        p_amount: 1000.0,
        p_account_id: wallet.id,
        p_counterparty_account_id: piggy.id,
        p_description: "Transfer Wallet to Piggy Bank",
        p_idempotency_key: "test-f-transfer",
      });
      expect(xfer.error).toBeNull();
      expect((await getBalances()).total).toBe("5379.84");
      expect((await getBalances()).piggy_bank).toBe("3600.00");

      // G. Shared Vada Pav purchase ₹60 (User ₹20, Friend A ₹20, Friend B ₹20)
      const { data: fA } = await clientA
        .from("friends")
        .insert({ user_id: userAId, name: "Friend A", upi_vpa: "frienda@okaxis" })
        .select()
        .single();
      const { data: fB } = await clientA
        .from("friends")
        .insert({ user_id: userAId, name: "Friend B" })
        .select()
        .single();

      const vadaPav = await clientA.rpc("rpc_post_shared_expense", {
        p_account_id: bank.id,
        p_total_amount: 60.0,
        p_user_share_amount: 20.0,
        p_split_method: "EQUAL",
        p_title: "Three Vada Pavs",
        p_category_id: food.id,
        p_splits: [
          { friend_id: fA.id, owed_amount: 20.0 },
          { friend_id: fB.id, owed_amount: 20.0 },
        ],
        p_idempotency_key: "test-g-vadapav",
      });
      expect(vadaPav.error).toBeNull();
      expect((await getBalances()).bank).toBe("1878.84");

      // H. Friend A repays ₹20 immediately through UPI (Bank +20)
      const repayA = await clientA.rpc("rpc_record_friend_repayment", {
        p_friend_id: fA.id,
        p_account_id: bank.id,
        p_amount: 20.0,
        p_idempotency_key: "test-h-repay-a",
      });
      expect(repayA.error).toBeNull();
      expect((await getBalances()).bank).toBe("1898.84");

      // I. Friend B repays ₹20 next day in cash (Wallet +20)
      const repayB = await clientA.rpc("rpc_record_friend_repayment", {
        p_friend_id: fB.id,
        p_account_id: wallet.id,
        p_amount: 20.0,
        p_idempotency_key: "test-i-repay-b",
      });
      expect(repayB.error).toBeNull();

      // J. Partial repayment: Friend A owes ₹100, receives ₹40 -> outstanding ₹60
      const bill100 = await clientA.rpc("rpc_post_shared_expense", {
        p_account_id: bank.id,
        p_total_amount: 100.0,
        p_user_share_amount: 0.0,
        p_split_method: "CUSTOM",
        p_title: "Dinner for Friend A",
        p_splits: [{ friend_id: fA.id, owed_amount: 100.0 }],
        p_idempotency_key: "test-j-bill100",
      });
      expect(bill100.error).toBeNull();

      const partial40 = await clientA.rpc("rpc_record_friend_repayment", {
        p_friend_id: fA.id,
        p_account_id: bank.id,
        p_amount: 40.0,
        p_idempotency_key: "test-j-repay40",
      });
      expect(partial40.error).toBeNull();

      const { data: splitA } = await clientA
        .from("expense_splits")
        .select("*")
        .eq("friend_id", fA.id)
        .eq("status", "PARTIAL")
        .single();
      expect(moneyStr(Number(splitA.owed_amount) - Number(splitA.paid_amount))).toBe("60.00");

      // K. One payment allocated against multiple bills (Friend B: two ₹50 bills, one ₹70 repayment -> ₹50 + ₹20)
      await clientA.rpc("rpc_post_shared_expense", {
        p_account_id: bank.id,
        p_total_amount: 50.0,
        p_user_share_amount: 0.0,
        p_split_method: "CUSTOM",
        p_title: "Bill 1",
        p_splits: [{ friend_id: fB.id, owed_amount: 50.0 }],
        p_idempotency_key: "test-k-b1",
      });
      await clientA.rpc("rpc_post_shared_expense", {
        p_account_id: bank.id,
        p_total_amount: 50.0,
        p_user_share_amount: 0.0,
        p_split_method: "CUSTOM",
        p_title: "Bill 2",
        p_splits: [{ friend_id: fB.id, owed_amount: 50.0 }],
        p_idempotency_key: "test-k-b2",
      });
      const { data: bUnpaid } = await clientA
        .from("expense_splits")
        .select("*")
        .eq("friend_id", fB.id)
        .eq("status", "UNPAID")
        .order("created_at", { ascending: true });
      expect(bUnpaid).toHaveLength(2);

      const multiRepay = await clientA.rpc("rpc_record_friend_repayment", {
        p_friend_id: fB.id,
        p_account_id: bank.id,
        p_amount: 70.0,
        p_allocations: [
          { expense_split_id: bUnpaid![0].id, amount: 50.0 },
          { expense_split_id: bUnpaid![1].id, amount: 20.0 },
        ],
        p_idempotency_key: "test-k-multi",
      });
      expect(multiRepay.error).toBeNull();

      // L. Refund of an existing personal purchase
      const expCoffee = await clientA.rpc("rpc_post_transaction", {
        p_txn_type: "EXPENSE",
        p_amount: 120.0,
        p_account_id: bank.id,
        p_description: "Cancelled coffee order",
        p_category_id: food.id,
        p_idempotency_key: "test-l-exp",
      });
      const refundCoffee = await clientA.rpc("rpc_post_transaction", {
        p_txn_type: "REFUND",
        p_amount: 120.0,
        p_account_id: bank.id,
        p_description: "Refund for cancelled coffee order",
        p_linked_transaction_id: expCoffee.data.transaction_id,
        p_idempotency_key: "test-l-ref",
      });
      expect(refundCoffee.error).toBeNull();

      // Check INCOME ledger sum is strictly 0.00 (neither repayments, transfers, mom cash, nor refunds inflated income!)
      const { data: incomeEntries } = await clientA
        .from("ledger_entries")
        .select("delta_amount")
        .eq("entry_scope", "INCOME");
      expect(incomeEntries ?? []).toHaveLength(0);

      // M & N. Failed UPI SMS & Duplicate SMS
      const failedSms = parseBankSms(
        "Your a/c no. XXXXX0139 transaction of Rs.300.00 has FAILED. UPI Ref no 555666777888-JKSBL"
      );
      expect(failedSms.isEligible).toBe(false);
      await clientA.from("bank_sms_events").insert({
        user_id: userAId,
        direction: failedSms.direction,
        parse_status: failedSms.status,
        dedupe_key: failedSms.dedupeKey,
        fallback_fingerprint: failedSms.fallbackFingerprint,
        redacted_preview: failedSms.redactedPreview,
      });

      const dupSms = parseBankSms(
        "Your a/c no. XXXXXXXXXXX0139 is debited for Rs.500.00 on 19-12-2026 13:19:27 and credited to VPA gpay-12197306070@okbizaxis (UPI Ref no 635328591378)-JKSBL"
      );
      const smsInsert1 = await clientA.from("bank_sms_events").insert({
        user_id: userAId,
        direction: dupSms.direction,
        amount: dupSms.amount,
        account_suffix: dupSms.accountSuffix,
        bank_code: dupSms.bankCode,
        upi_ref: dupSms.upiRef,
        counterparty_vpa: dupSms.counterpartyVpa,
        parse_status: dupSms.status,
        dedupe_key: dupSms.dedupeKey,
        fallback_fingerprint: dupSms.fallbackFingerprint,
        redacted_preview: dupSms.redactedPreview,
      });
      expect(smsInsert1.error).toBeNull();
      const smsInsert2 = await clientA.from("bank_sms_events").insert({
        user_id: userAId,
        direction: dupSms.direction,
        amount: dupSms.amount,
        account_suffix: dupSms.accountSuffix,
        bank_code: dupSms.bankCode,
        upi_ref: dupSms.upiRef,
        counterparty_vpa: dupSms.counterpartyVpa,
        parse_status: dupSms.status,
        dedupe_key: dupSms.dedupeKey,
        fallback_fingerprint: dupSms.fallbackFingerprint,
        redacted_preview: dupSms.redactedPreview,
      });
      expect(smsInsert2.error).not.toBeNull(); // duplicate blocked at DB level!

      // O. Forgiven debt: ₹20 written off from ₹100 (create fresh Friend C owing ₹100 -> write off ₹20 -> ₹80 left)
      const { data: fC } = await clientA
        .from("friends")
        .insert({ user_id: userAId, name: "Friend C" })
        .select()
        .single();
      await clientA.rpc("rpc_post_shared_expense", {
        p_account_id: bank.id,
        p_total_amount: 100.0,
        p_user_share_amount: 0.0,
        p_split_method: "CUSTOM",
        p_title: "Concert ticket",
        p_splits: [{ friend_id: fC.id, owed_amount: 100.0 }],
        p_idempotency_key: "test-o-bill",
      });
      const balBeforeWo = await getBalances();
      const wo = await clientA.rpc("rpc_writeoff_friend_debt", {
        p_friend_id: fC.id,
        p_amount: 20.0,
        p_reason: "Forgave ₹20",
        p_idempotency_key: "test-o-wo",
      });
      expect(wo.error).toBeNull();
      expect(await getBalances()).toEqual(balBeforeWo); // No account change!
      const { data: splitC } = await clientA
        .from("expense_splits")
        .select("*")
        .eq("friend_id", fC.id)
        .single();
      expect(
        moneyStr(
          Number(splitC.owed_amount) -
            Number(splitC.paid_amount) -
            Number(splitC.written_off_amount)
        )
      ).toBe("80.00");

      // P. Reconciliation adjustment (creates BALANCE_ADJUSTMENT transaction, never silent overwrite)
      const currentBals = await getBalances();
      const newBankTarget = Number(currentBals.bank) + 10.0;
      const recon = await clientA.rpc("rpc_complete_reconciliation", {
        p_reconcile_date: "2026-12-19",
        p_made_other_payments: "NO",
        p_cash_repayment_received: false,
        p_family_transfer_occurred: false,
        p_items: [
          {
            account_id: bank.id,
            actual_balance: newBankTarget,
            notes: "Found ₹10 bank interest/adjustment",
          },
        ],
      });
      expect(recon.error).toBeNull();
      expect(recon.data.adjustments_created).toBe(1);
      expect((await getBalances()).bank).toBe(moneyStr(newBankTarget));

      // Final Ledger Integrity Check across ALL transactions and ALL accounts!
      const integrity = await clientA.rpc("rpc_verify_ledger_integrity");
      expect(integrity.error).toBeNull();
      expect(integrity.data.is_balanced).toBe(true);
      expect(integrity.data.unbalanced_transactions).toHaveLength(0);
      expect(integrity.data.account_mismatches).toHaveLength(0);
    });
  }
);
