import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const budgetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  categoryId: z.string().uuid().nullable().optional(),
  periodType: z.enum(["WEEKLY", "MONTHLY"]),
  limitAmount: z.number().positive().max(100000000),
  warningThresholdPct: z.number().int().min(1).max(100).default(80),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const [budgetsRes, txnsRes] = await Promise.all([
    auth.supabase
      .from("budgets")
      .select("*, categories(id,name,color)")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false }),
    auth.supabase
      .from("transactions")
      .select("category_id, personal_expense_amount, effective_date, status")
      .eq("user_id", auth.user.id)
      .eq("status", "POSTED")
      .gt("personal_expense_amount", 0),
  ]);

  if (budgetsRes.error) return safeErrorResponse(budgetsRes.error, "Failed to load budgets");

  return NextResponse.json({
    budgets: budgetsRes.data ?? [],
    personalExpenses: txnsRes.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = budgetSchema.parse(await req.json());
    const { data, error } = await auth.supabase
      .from("budgets")
      .insert({
        user_id: auth.user.id,
        name: body.name,
        category_id: body.categoryId ?? null,
        period_type: body.periodType,
        limit_amount: body.limitAmount,
        warning_threshold_pct: body.warningThresholdPct,
        ...(body.startDate ? { start_date: body.startDate } : {}),
      })
      .select("*, categories(id,name,color)")
      .single();

    if (error) return safeErrorResponse(error, "Failed to create budget");
    return NextResponse.json({ budget: data }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid budget payload");
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing budget id" }, { status: 400 });

  const { error } = await auth.supabase
    .from("budgets")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);
  if (error) return safeErrorResponse(error, "Failed to delete budget");
  return NextResponse.json({ deleted: true });
}
