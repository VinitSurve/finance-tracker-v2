import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const linkSchema = z.object({
  personId: z.string().uuid(),
  contributionTransactionId: z.string().uuid(),
  purchaseTransactionId: z.string().uuid(),
  amount: z.number().positive(),
  notes: z.string().trim().max(250).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = linkSchema.parse(await req.json());
    const { data, error } = await auth.supabase.rpc("rpc_link_family_funding", {
      p_person_id: body.personId,
      p_contribution_transaction_id: body.contributionTransactionId,
      p_purchase_transaction_id: body.purchaseTransactionId,
      p_amount: body.amount,
      p_notes: body.notes ?? null,
    });

    if (error) return safeErrorResponse(error, "Failed to link family funding");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid family link payload");
  }
}
