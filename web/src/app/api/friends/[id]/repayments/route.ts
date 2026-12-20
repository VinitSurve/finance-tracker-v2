import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse, uuidSchema } from "@/lib/security";

const repaymentSchema = z.object({
  accountId: z.string().uuid(),
  amount: z.number().positive().max(100000000),
  receivedAt: z.string().datetime({ offset: true }).optional(),
  paymentMethodId: z.string().uuid().nullable().optional(),
  allocations: z
    .array(
      z.object({
        expense_split_id: z.string().uuid(),
        amount: z.number().positive(),
      })
    )
    .nullable()
    .optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  idempotencyKey: z.string().trim().max(160).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, {
    writable: true,
    rateLimit: { max: 40, windowMs: 60_000, bucket: "friend_repayment" },
  });
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const id = uuidSchema.parse(rawId);
    const body = repaymentSchema.parse(await req.json());
    const { data, error } = await auth.supabase.rpc("rpc_record_friend_repayment", {
      p_friend_id: id,
      p_account_id: body.accountId,
      p_amount: body.amount,
      p_received_at: body.receivedAt ?? new Date().toISOString(),
      p_payment_method_id: body.paymentMethodId ?? null,
      p_allocations: body.allocations ?? null,
      p_notes: body.notes ?? null,
      p_source_type: auth.channel === "android-companion" ? "ANDROID_SMS" : "MANUAL",
      p_idempotency_key: body.idempotencyKey ?? null,
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });

    if (error) return safeErrorResponse(error, "Failed to record repayment");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid repayment payload");
  }
}
