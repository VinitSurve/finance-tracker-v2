import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse, uuidSchema } from "@/lib/security";

const confirmSchema = z.object({
  action: z.enum(["CONFIRM", "IGNORE"]).default("CONFIRM"),
  classification: z
    .enum([
      "EXPENSE",
      "INCOME",
      "FUNDED_PURCHASE",
      "SHARED_EXPENSE",
      "FRIEND_REPAYMENT",
      "REFUND",
      "INTERNAL_TRANSFER",
      "CASH_UPI_EXCHANGE",
    ])
    .optional(),
  accountId: z.string().uuid().optional(),
  counterpartyAccountId: z.string().uuid().nullable().optional(),
  paymentMethodId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  fundedByPersonId: z.string().uuid().nullable().optional(),
  friendId: z.string().uuid().nullable().optional(),
  linkedTransactionId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(200).optional(),
  userShareAmount: z.number().min(0).optional(),
  splits: z
    .array(
      z.object({
        friend_id: z.string().uuid(),
        owed_amount: z.number().positive(),
      })
    )
    .optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const id = uuidSchema.parse(rawId);
    const body = confirmSchema.parse(await req.json());

    const { data: sms, error: smsErr } = await auth.supabase
      .from("bank_sms_events")
      .select("*")
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .single();

    if (smsErr || !sms) {
      return NextResponse.json({ error: "SMS event not found" }, { status: 404 });
    }

    if (sms.parse_status === "CONFIRMED" && sms.matched_transaction_id) {
      return NextResponse.json({
        ok: true,
        alreadyConfirmed: true,
        transactionId: sms.matched_transaction_id,
      });
    }

    if (body.action === "IGNORE") {
      await auth.supabase
        .from("bank_sms_events")
        .update({ parse_status: "IGNORED" })
        .eq("id", id)
        .eq("user_id", auth.user.id);
      return NextResponse.json({ ok: true, status: "IGNORED" });
    }

    if (!sms.amount || !body.classification || !body.accountId) {
      return NextResponse.json(
        { error: "classification and accountId are required to confirm SMS event" },
        { status: 400 }
      );
    }

    const amount = Number(sms.amount);
    const idempotencyKey = `sms-${sms.dedupe_key}`;
    const desc =
      body.description ||
      sms.merchant ||
      (sms.counterparty_vpa ? `UPI ${sms.direction} (${sms.counterparty_vpa})` : `Bank ${sms.direction}`);

    let txnId: string | null = null;

    if (body.classification === "FRIEND_REPAYMENT") {
      if (!body.friendId) {
        return NextResponse.json({ error: "friendId required for friend repayment" }, { status: 400 });
      }
      const { data, error } = await auth.supabase.rpc("rpc_record_friend_repayment", {
        p_friend_id: body.friendId,
        p_account_id: body.accountId,
        p_amount: amount,
        p_received_at: sms.occurred_at ?? new Date().toISOString(),
        p_payment_method_id: body.paymentMethodId ?? null,
        p_notes: desc,
        p_source_type: "ANDROID_SMS",
        p_idempotency_key: idempotencyKey,
        p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
      });
      if (error) return safeErrorResponse(error, "Failed to confirm repayment");
      txnId = data.transaction_id;
    } else if (body.classification === "SHARED_EXPENSE") {
      if (!body.splits || body.splits.length === 0) {
        return NextResponse.json({ error: "splits required for shared expense" }, { status: 400 });
      }
      const { data, error } = await auth.supabase.rpc("rpc_post_shared_expense", {
        p_account_id: body.accountId,
        p_total_amount: amount,
        p_user_share_amount: body.userShareAmount ?? 0,
        p_split_method: "CUSTOM",
        p_title: desc,
        p_splits: body.splits,
        p_occurred_at: sms.occurred_at ?? new Date().toISOString(),
        p_payment_method_id: body.paymentMethodId ?? null,
        p_category_id: body.categoryId ?? null,
        p_merchant: sms.merchant ?? null,
        p_source_type: "ANDROID_SMS",
        p_idempotency_key: idempotencyKey,
        p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
      });
      if (error) return safeErrorResponse(error, "Failed to confirm shared expense");
      txnId = data.transaction_id;
    } else {
      const { data, error } = await auth.supabase.rpc("rpc_post_transaction", {
        p_txn_type: body.classification,
        p_amount: amount,
        p_account_id: body.accountId,
        p_description: desc,
        p_occurred_at: sms.occurred_at ?? new Date().toISOString(),
        p_counterparty_account_id: body.counterpartyAccountId ?? null,
        p_payment_method_id: body.paymentMethodId ?? null,
        p_category_id: body.categoryId ?? null,
        p_merchant: sms.merchant ?? null,
        p_funded_by_person_id: body.fundedByPersonId ?? null,
        p_funding_role: body.classification === "FUNDED_PURCHASE" ? "PURCHASE" : null,
        p_linked_transaction_id: body.linkedTransactionId ?? null,
        p_source_type: "ANDROID_SMS",
        p_idempotency_key: idempotencyKey,
        p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
      });
      if (error) return safeErrorResponse(error, "Failed to confirm transaction");
      txnId = data.transaction_id;
    }

    await auth.supabase
      .from("bank_sms_events")
      .update({
        parse_status: "CONFIRMED",
        matched_transaction_id: txnId,
      })
      .eq("id", id)
      .eq("user_id", auth.user.id);

    return NextResponse.json({ ok: true, transactionId: txnId });
  } catch (err) {
    return safeErrorResponse(err, "Failed to confirm SMS event");
  }
}
