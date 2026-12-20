import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const prefsSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  dailyReconciliationEnabled: z.boolean().optional(),
  reconciliationHour: z.number().int().min(0).max(23).optional(),
  reconciliationMinute: z.number().int().min(0).max(59).optional(),
  smsAutoPromptEnabled: z.boolean().optional(),
  budgetAlertsEnabled: z.boolean().optional(),
  recurringRemindersEnabled: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const [profileRes, prefsRes, integrityRes] = await Promise.all([
    auth.supabase.from("profiles").select("*").eq("id", auth.user.id).maybeSingle(),
    auth.supabase.from("notification_preferences").select("*").eq("user_id", auth.user.id).maybeSingle(),
    auth.supabase.rpc("rpc_verify_ledger_integrity"),
  ]);

  return NextResponse.json({
    profile: profileRes.data,
    preferences: prefsRes.data,
    ledgerIntegrity: integrityRes.data,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = prefsSchema.parse(await req.json());
    if (body.displayName) {
      await auth.supabase
        .from("profiles")
        .update({ display_name: body.displayName })
        .eq("id", auth.user.id);
    }

    const patch: Record<string, unknown> = {};
    if (body.dailyReconciliationEnabled !== undefined)
      patch.daily_reconciliation_enabled = body.dailyReconciliationEnabled;
    if (body.reconciliationHour !== undefined)
      patch.reconciliation_hour = body.reconciliationHour;
    if (body.reconciliationMinute !== undefined)
      patch.reconciliation_minute = body.reconciliationMinute;
    if (body.smsAutoPromptEnabled !== undefined)
      patch.sms_auto_prompt_enabled = body.smsAutoPromptEnabled;
    if (body.budgetAlertsEnabled !== undefined)
      patch.budget_alerts_enabled = body.budgetAlertsEnabled;
    if (body.recurringRemindersEnabled !== undefined)
      patch.recurring_reminders_enabled = body.recurringRemindersEnabled;

    if (Object.keys(patch).length > 0) {
      const { error } = await auth.supabase
        .from("notification_preferences")
        .update(patch)
        .eq("user_id", auth.user.id);
      if (error) return safeErrorResponse(error, "Failed to save preferences");
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return safeErrorResponse(err, "Invalid settings payload");
  }
}
