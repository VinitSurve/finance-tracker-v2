import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const goalSchema = z.object({
  title: z.string().trim().min(1).max(120),
  targetAmount: z.number().positive().max(100000000),
  currentAmount: z.number().min(0).max(100000000).default(0),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  linkedAccountId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

const patchGoalSchema = z.object({
  id: z.string().uuid(),
  currentAmount: z.number().min(0).max(100000000),
  status: z.enum(["ACTIVE", "COMPLETED", "PAUSED"]).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("financial_goals")
    .select("*, accounts(id,name)")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false });

  if (error) return safeErrorResponse(error, "Failed to load goals");
  return NextResponse.json({ goals: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = goalSchema.parse(await req.json());
    const { data, error } = await auth.supabase
      .from("financial_goals")
      .insert({
        user_id: auth.user.id,
        title: body.title,
        target_amount: body.targetAmount,
        current_amount: body.currentAmount,
        target_date: body.targetDate ?? null,
        linked_account_id: body.linkedAccountId ?? null,
        status: body.currentAmount >= body.targetAmount ? "COMPLETED" : "ACTIVE",
        notes: body.notes ?? null,
      })
      .select()
      .single();

    if (error) return safeErrorResponse(error, "Failed to create goal");
    return NextResponse.json({ goal: data }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid goal payload");
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = patchGoalSchema.parse(await req.json());
    const { data, error } = await auth.supabase
      .from("financial_goals")
      .update({
        current_amount: body.currentAmount,
        ...(body.status ? { status: body.status } : {}),
      })
      .eq("id", body.id)
      .eq("user_id", auth.user.id)
      .select()
      .single();

    if (error) return safeErrorResponse(error, "Failed to update goal");
    return NextResponse.json({ goal: data });
  } catch (err) {
    return safeErrorResponse(err, "Invalid goal update");
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing goal id" }, { status: 400 });

  const { error } = await auth.supabase
    .from("financial_goals")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);
  if (error) return safeErrorResponse(error, "Failed to delete goal");
  return NextResponse.json({ deleted: true });
}
