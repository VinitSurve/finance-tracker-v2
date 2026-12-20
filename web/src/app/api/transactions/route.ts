import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse, sanitizePostgrestSearch, uuidSchema } from "@/lib/security";

const postTxnSchema = z.object({
  txnType: z.enum([
    "INCOME",
    "EXPENSE",
    "INTERNAL_TRANSFER",
    "FUNDED_PURCHASE",
    "CASH_UPI_EXCHANGE",
    "REFUND",
  ]),
  amount: z.number().positive().max(100000000),
  accountId: z.string().uuid(),
  description: z.string().trim().min(1).max(200),
  occurredAt: z.string().datetime({ offset: true }).optional(),
  counterpartyAccountId: z.string().uuid().nullable().optional(),
  paymentMethodId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  fundedByPersonId: z.string().uuid().nullable().optional(),
  fundingRole: z.enum(["CONTRIBUTION", "PURCHASE"]).nullable().optional(),
  linkedTransactionId: z.string().uuid().nullable().optional(),
  exchangeLeg: z.enum(["CASH_RECEIVED", "UPI_SENT"]).nullable().optional(),
  transactionGroupId: z.string().uuid().nullable().optional(),
  sourceType: z.enum(["MANUAL", "ANDROID_SMS", "RECONCILIATION", "RECURRING_CONFIRMED"]).optional(),
  idempotencyKey: z.string().trim().max(160).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const sp = req.nextUrl.searchParams;
    const type = sp.get("type");
    const accountId = sp.get("accountId");
    const from = sp.get("from");
    const to = sp.get("to");
    const q = sp.get("q");
    const sortBy = sp.get("sort") === "amount" ? "amount" : "occurred_at";
    const asc = sp.get("dir") === "asc";
    const page = Math.max(1, Number(sp.get("page") ?? "1"));
    const pageSize = Math.min(100, Math.max(10, Number(sp.get("pageSize") ?? "25")));

    let query = auth.supabase
      .from("transactions")
      .select(
        "*, accounts!transactions_account_id_fkey(id,name,slug), counterparty:accounts!transactions_counterparty_account_id_fkey(id,name,slug), categories(id,name,color), people(id,name), payment_methods(id,name)",
        { count: "exact" }
      )
      .eq("user_id", auth.user.id);

    if (type && type !== "ALL") query = query.eq("txn_type", type);
    if (accountId && accountId !== "ALL") {
      const validAccountId = uuidSchema.parse(accountId);
      query = query.or(`account_id.eq.${validAccountId},counterparty_account_id.eq.${validAccountId}`);
    }
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) query = query.gte("effective_date", from);
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) query = query.lte("effective_date", to);
    if (q) {
      const cleanQ = sanitizePostgrestSearch(q);
      if (cleanQ) query = query.or(`description.ilike.%${cleanQ}%,merchant.ilike.%${cleanQ}%`);
    }

    const offset = (page - 1) * pageSize;
    const { data, count, error } = await query
      .order(sortBy, { ascending: asc })
      .range(offset, offset + pageSize - 1);

    if (error) return safeErrorResponse(error, "Failed to fetch transactions");
    return NextResponse.json({
      items: data ?? [],
      total: count ?? 0,
      page,
      pageSize,
    });
  } catch (err) {
    return safeErrorResponse(err, "Failed to query transactions");
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, {
    writable: true,
    rateLimit: { max: 60, windowMs: 60_000, bucket: "post_txn" },
  });
  if (!auth.ok) return auth.response;

  try {
    const body = postTxnSchema.parse(await req.json());
    const { data, error } = await auth.supabase.rpc("rpc_post_transaction", {
      p_txn_type: body.txnType,
      p_amount: body.amount,
      p_account_id: body.accountId,
      p_description: body.description,
      p_occurred_at: body.occurredAt ?? new Date().toISOString(),
      p_counterparty_account_id: body.counterpartyAccountId ?? null,
      p_payment_method_id: body.paymentMethodId ?? null,
      p_category_id: body.categoryId ?? null,
      p_merchant: body.merchant ?? null,
      p_funded_by_person_id: body.fundedByPersonId ?? null,
      p_funding_role: body.fundingRole ?? null,
      p_linked_transaction_id: body.linkedTransactionId ?? null,
      p_exchange_leg: body.exchangeLeg ?? null,
      p_transaction_group_id: body.transactionGroupId ?? null,
      p_source_type: body.sourceType ?? "MANUAL",
      p_idempotency_key: body.idempotencyKey ?? null,
      p_notes: body.notes ?? null,
      p_metadata: {},
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });

    if (error) return safeErrorResponse(error, "Failed to post transaction");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid transaction payload");
  }
}
