import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const recurringSchema = z.object({
  title: z.string().trim().min(1).max(120),
  txnType: z.enum(["EXPENSE", "INCOME"]).default("EXPENSE"),
  kind: z.enum(["SUBSCRIPTION", "EMI", "BILL", "SALARY", "OTHER"]).default("SUBSCRIPTION"),
  amount: z.number().positive().max(100000000),
  frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]).default("MONTHLY"),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accountId: z.string().uuid(),
  categoryId: z.string().uuid().nullable().optional(),
  paymentMethodId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("recurring_payments")
    .select("*, accounts(id,name), categories(id,name,color), payment_methods(id,name)")
    .eq("user_id", auth.user.id)
    .order("next_due_date", { ascending: true });

  if (error) return safeErrorResponse(error, "Failed to load recurring payments");
  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = recurringSchema.parse(await req.json());
    const { data, error } = await auth.supabase
      .from("recurring_payments")
      .insert({
        user_id: auth.user.id,
        title: body.title,
        txn_type: body.txnType,
        kind: body.kind,
        amount: body.amount,
        frequency: body.frequency,
        next_due_date: body.nextDueDate,
        account_id: body.accountId,
        category_id: body.categoryId ?? null,
        payment_method_id: body.paymentMethodId ?? null,
        notes: body.notes ?? null,
      })
      .select()
      .single();

    if (error) return safeErrorResponse(error, "Failed to create recurring reminder");
    return NextResponse.json({ item: data }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid recurring payment payload");
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing recurring payment id" }, { status: 400 });

  const { error } = await auth.supabase
    .from("recurring_payments")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);
  if (error) return safeErrorResponse(error, "Failed to delete recurring payment");
  return NextResponse.json({ deleted: true });
}
