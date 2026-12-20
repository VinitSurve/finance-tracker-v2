import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse, uuidSchema } from "@/lib/security";

const writeoffSchema = z.object({
  amount: z.number().positive().max(100000000),
  expenseSplitId: z.string().uuid().nullable().optional(),
  reason: z.string().trim().min(1).max(200).default("Debt forgiven"),
  idempotencyKey: z.string().trim().max(160).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, {
    writable: true,
    rateLimit: { max: 20, windowMs: 60_000, bucket: "friend_writeoff" },
  });
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const id = uuidSchema.parse(rawId);
    const body = writeoffSchema.parse(await req.json());
    const { data, error } = await auth.supabase.rpc("rpc_writeoff_friend_debt", {
      p_friend_id: id,
      p_amount: body.amount,
      p_expense_split_id: body.expenseSplitId ?? null,
      p_reason: body.reason,
      p_idempotency_key: body.idempotencyKey ?? null,
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });

    if (error) return safeErrorResponse(error, "Failed to write off debt");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid write-off payload");
  }
}
