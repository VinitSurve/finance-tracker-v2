import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse, uuidSchema } from "@/lib/security";

const reverseSchema = z.object({
  reason: z.string().trim().min(1).max(200).default("User requested reversal"),
  idempotencyKey: z.string().trim().max(160).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, {
    writable: true,
    rateLimit: { max: 30, windowMs: 60_000, bucket: "reverse_txn" },
  });
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const id = uuidSchema.parse(rawId);
    const body = reverseSchema.parse(await req.json().catch(() => ({})));
    const { data, error } = await auth.supabase.rpc("rpc_reverse_transaction", {
      p_transaction_id: id,
      p_reason: body.reason,
      p_idempotency_key: body.idempotencyKey ?? null,
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });
    if (error) return safeErrorResponse(error, "Failed to reverse transaction");
    return NextResponse.json(data);
  } catch (err) {
    return safeErrorResponse(err, "Invalid reversal request");
  }
}
