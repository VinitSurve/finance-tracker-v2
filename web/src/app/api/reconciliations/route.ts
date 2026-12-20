import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const reconciliationSchema = z.object({
  reconcileDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  madeOtherPayments: z.enum(["YES", "NO", "NOT_SURE"]),
  cashRepaymentReceived: z.boolean().default(false),
  familyTransferOccurred: z.boolean().default(false),
  notes: z.string().trim().max(400).nullable().optional(),
  items: z
    .array(
      z.object({
        account_id: z.string().uuid(),
        actual_balance: z.number(),
        notes: z.string().trim().max(200).optional(),
      })
    )
    .min(1),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const [sessionsRes, smsRes] = await Promise.all([
    auth.supabase
      .from("reconciliation_sessions")
      .select("*, reconciliation_items(*, accounts(id,name,slug))")
      .eq("user_id", auth.user.id)
      .order("reconcile_date", { ascending: false })
      .limit(60),
    auth.supabase
      .from("bank_sms_events")
      .select("*, friends(id,name)")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (sessionsRes.error) {
    return safeErrorResponse(sessionsRes.error, "Failed to load reconciliations");
  }

  return NextResponse.json({
    sessions: sessionsRes.data ?? [],
    smsEvents: smsRes.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = reconciliationSchema.parse(await req.json());
    const { data, error } = await auth.supabase.rpc("rpc_complete_reconciliation", {
      p_reconcile_date: body.reconcileDate,
      p_made_other_payments: body.madeOtherPayments,
      p_cash_repayment_received: body.cashRepaymentReceived,
      p_family_transfer_occurred: body.familyTransferOccurred,
      p_items: body.items,
      p_notes: body.notes ?? null,
      p_source_type: auth.channel === "android-companion" ? "ANDROID_SMS" : "RECONCILIATION",
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });

    if (error) return safeErrorResponse(error, "Failed to complete reconciliation");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid reconciliation payload");
  }
}
