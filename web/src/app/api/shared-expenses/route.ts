import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const sharedExpenseSchema = z.object({
  accountId: z.string().uuid(),
  totalAmount: z.number().positive().max(100000000),
  userShareAmount: z.number().min(0).max(100000000),
  splitMethod: z.enum(["EQUAL", "CUSTOM", "PERCENTAGE", "ITEMIZED"]),
  title: z.string().trim().min(1).max(200),
  occurredAt: z.string().datetime({ offset: true }).optional(),
  paymentMethodId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  idempotencyKey: z.string().trim().max(160).nullable().optional(),
  splits: z
    .array(
      z.object({
        friend_id: z.string().uuid(),
        owed_amount: z.number().positive(),
        item_details: z.array(z.unknown()).optional(),
      })
    )
    .min(1),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("shared_expenses")
    .select("*, expense_splits(*, friends(id,name,upi_vpa))")
    .eq("user_id", auth.user.id)
    .order("occurred_at", { ascending: false })
    .limit(100);

  if (error) return safeErrorResponse(error, "Failed to fetch shared expenses");
  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, {
    writable: true,
    rateLimit: { max: 40, windowMs: 60_000, bucket: "shared_exp" },
  });
  if (!auth.ok) return auth.response;

  try {
    const body = sharedExpenseSchema.parse(await req.json());
    const { data, error } = await auth.supabase.rpc("rpc_post_shared_expense", {
      p_account_id: body.accountId,
      p_total_amount: body.totalAmount,
      p_user_share_amount: body.userShareAmount,
      p_split_method: body.splitMethod,
      p_title: body.title,
      p_splits: body.splits,
      p_occurred_at: body.occurredAt ?? new Date().toISOString(),
      p_payment_method_id: body.paymentMethodId ?? null,
      p_category_id: body.categoryId ?? null,
      p_merchant: body.merchant ?? null,
      p_notes: body.notes ?? null,
      p_source_type: auth.channel === "android-companion" ? "ANDROID_SMS" : "MANUAL",
      p_idempotency_key: body.idempotencyKey ?? null,
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });

    if (error) return safeErrorResponse(error, "Failed to post shared expense");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid shared expense payload");
  }
}
