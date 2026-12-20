import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBankSms } from "@/lib/sms-parser";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const smsIngestSchema = z.object({
  // Either pre-parsed normalized payload from Android companion OR raw message for explicit manual share/import fallback
  rawMessage: z.string().max(1000).optional(),
  sender: z.string().max(60).optional(),
  direction: z.enum(["CREDIT", "DEBIT", "UNKNOWN"]).optional(),
  amount: z.number().positive().optional(),
  accountSuffix: z.string().max(10).nullable().optional(),
  bankCode: z.string().max(20).nullable().optional(),
  upiRef: z.string().max(40).nullable().optional(),
  counterpartyVpa: z.string().max(120).nullable().optional(),
  merchant: z.string().max(120).nullable().optional(),
  balanceAfter: z.number().nullable().optional(),
  txMode: z.string().max(30).nullable().optional(),
  occurredAt: z.string().datetime({ offset: true }).nullable().optional(),
  dedupeKey: z.string().max(200).optional(),
  fallbackFingerprint: z.string().max(128).optional(),
  redactedPreview: z.string().max(260).optional(),
  sourceDevice: z.string().max(80).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("bank_sms_events")
    .select("*, friends(id,name,upi_vpa)")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return safeErrorResponse(error, "Failed to load SMS events");
  return NextResponse.json({ events: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, {
    writable: true,
    rateLimit: { max: 60, windowMs: 60_000, bucket: "sms_ingest" },
  });
  if (!auth.ok) return auth.response;

  try {
    const body = smsIngestSchema.parse(await req.json());
    const parsed = body.rawMessage ? parseBankSms(body.rawMessage, body.sender) : null;

    const direction = body.direction ?? parsed?.direction ?? "UNKNOWN";
    const amount = body.amount ?? (parsed?.amount ? Number(parsed.amount) : null);
    const accountSuffix = body.accountSuffix ?? parsed?.accountSuffix ?? null;
    const bankCode = body.bankCode ?? parsed?.bankCode ?? null;
    const upiRef = body.upiRef ?? parsed?.upiRef ?? null;
    const counterpartyVpa = body.counterpartyVpa ?? parsed?.counterpartyVpa ?? null;
    const merchant = body.merchant ?? parsed?.merchant ?? null;
    const balanceAfter = body.balanceAfter ?? (parsed?.balanceAfter ? Number(parsed.balanceAfter) : null);
    const txMode = body.txMode ?? parsed?.txMode ?? null;
    const occurredAt = body.occurredAt ?? parsed?.occurredAtIso ?? new Date().toISOString();
    const dedupeKey = body.dedupeKey ?? parsed?.dedupeKey;
    const fallbackFingerprint = body.fallbackFingerprint ?? parsed?.fallbackFingerprint;
    const redactedPreview = body.redactedPreview ?? parsed?.redactedPreview ?? "";
    const parseStatus = parsed ? parsed.status : "PENDING_CONFIRMATION";

    if (!dedupeKey || !fallbackFingerprint) {
      return NextResponse.json(
        { error: "Either rawMessage or dedupeKey+fallbackFingerprint is required" },
        { status: 400 }
      );
    }

    // Check duplicate before inserting using parameterized .eq() lookups (no PostgREST .or string interpolation)
    const byDedupe = await auth.supabase
      .from("bank_sms_events")
      .select("*")
      .eq("user_id", auth.user.id)
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();

    const byFp = byDedupe.data
      ? null
      : await auth.supabase
          .from("bank_sms_events")
          .select("*")
          .eq("user_id", auth.user.id)
          .eq("fallback_fingerprint", fallbackFingerprint)
          .maybeSingle();

    const existing = byDedupe.data ?? byFp?.data ?? null;

    if (existing) {
      return NextResponse.json({
        ok: true,
        duplicate: true,
        event: existing,
      });
    }

    // Suggest friend repayment match for incoming CREDIT if VPA matches OR outstanding split amount matches
    let suggestedFriendId: string | null = null;
    let suggestedRefundTxnId: string | null = null;

    if (direction === "CREDIT" && amount && parseStatus === "PENDING_CONFIRMATION") {
      if (counterpartyVpa) {
        const { data: matchedFriend } = await auth.supabase
          .from("friends")
          .select("id")
          .eq("user_id", auth.user.id)
          .ilike("upi_vpa", counterpartyVpa)
          .maybeSingle();
        if (matchedFriend) suggestedFriendId = matchedFriend.id;
      }

      if (!suggestedFriendId) {
        const { data: unpaidSplits } = await auth.supabase
          .from("expense_splits")
          .select("friend_id, owed_amount, paid_amount, written_off_amount")
          .eq("user_id", auth.user.id)
          .in("status", ["UNPAID", "PARTIAL"]);

        const match = (unpaidSplits ?? []).find((sp) => {
          const rem = Number(sp.owed_amount) - Number(sp.paid_amount) - Number(sp.written_off_amount);
          return Math.abs(rem - amount) < 0.01;
        });
        if (match) suggestedFriendId = match.friend_id;
      }

      if (parsed?.isRefundOrReversal || !suggestedFriendId) {
        const { data: recentExp } = await auth.supabase
          .from("transactions")
          .select("id, amount, merchant, description")
          .eq("user_id", auth.user.id)
          .eq("status", "POSTED")
          .in("txn_type", ["EXPENSE", "FUNDED_PURCHASE"])
          .eq("amount", amount)
          .order("occurred_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (recentExp) suggestedRefundTxnId = recentExp.id;
      }
    }

    const { data, error } = await auth.supabase
      .from("bank_sms_events")
      .insert({
        user_id: auth.user.id,
        direction,
        amount,
        account_suffix: accountSuffix,
        bank_code: bankCode,
        upi_ref: upiRef,
        counterparty_vpa: counterpartyVpa,
        merchant,
        balance_after: balanceAfter,
        tx_mode: txMode,
        occurred_at: occurredAt,
        parse_status: parseStatus,
        dedupe_key: dedupeKey,
        fallback_fingerprint: fallbackFingerprint,
        redacted_preview: redactedPreview,
        suggested_friend_id: suggestedFriendId,
        suggested_refund_txn_id: suggestedRefundTxnId,
        source_device: body.sourceDevice ?? auth.channel,
      })
      .select("*, friends(id,name,upi_vpa)")
      .single();

    if (error) return safeErrorResponse(error, "Failed to save SMS event");
    return NextResponse.json({ ok: true, duplicate: false, event: data }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid SMS event payload");
  }
}
