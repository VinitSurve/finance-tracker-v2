import { NextRequest, NextResponse } from "next/server";
import { requireAuth, safeErrorResponse, uuidSchema } from "@/lib/security";

function advanceDate(dateStr: string, freq: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (freq === "DAILY") d.setUTCDate(d.getUTCDate() + 1);
  else if (freq === "WEEKLY") d.setUTCDate(d.getUTCDate() + 7);
  else if (freq === "YEARLY") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Confirms a recurring reminder explicitly into a posted transaction and advances next_due_date.
 * Recurring schedules NEVER post unverified transactions automatically without confirmation.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const id = uuidSchema.parse(rawId);
    const { data: rec, error: recErr } = await auth.supabase
      .from("recurring_payments")
      .select("*")
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .single();

    if (recErr || !rec) {
      return NextResponse.json({ error: "Recurring item not found" }, { status: 404 });
    }

    const idem = `recurring-${rec.id}-${rec.next_due_date}`;
    const { data: posted, error: postErr } = await auth.supabase.rpc("rpc_post_transaction", {
      p_txn_type: rec.txn_type,
      p_amount: Number(rec.amount),
      p_account_id: rec.account_id,
      p_description: `${rec.title} (${rec.kind})`,
      p_category_id: rec.category_id,
      p_payment_method_id: rec.payment_method_id,
      p_source_type: "RECURRING_CONFIRMED",
      p_idempotency_key: idem,
      p_notes: rec.notes,
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });

    if (postErr) return safeErrorResponse(postErr, "Failed to confirm recurring payment");

    const nextDue = advanceDate(rec.next_due_date, rec.frequency);
    await auth.supabase
      .from("recurring_payments")
      .update({ next_due_date: nextDue, last_reminded_at: new Date().toISOString() })
      .eq("id", rec.id)
      .eq("user_id", auth.user.id);

    return NextResponse.json({ ...posted, nextDueDate: nextDue });
  } catch (err) {
    return safeErrorResponse(err, "Failed to confirm recurring payment");
  }
}
