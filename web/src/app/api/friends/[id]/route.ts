import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse, uuidSchema } from "@/lib/security";

const updateFriendSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  upiVpa: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  isArchived: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const parsedId = uuidSchema.safeParse((await context.params).id);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid friend id" }, { status: 400 });
  const id = parsedId.data;

  const [friendRes, splitsRes, repRes] = await Promise.all([
    auth.supabase
      .from("friends")
      .select("*")
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .single(),
    auth.supabase
      .from("expense_splits")
      .select("*, shared_expenses(id,title,total_amount,occurred_at,transaction_id)")
      .eq("friend_id", id)
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false }),
    auth.supabase
      .from("friend_repayments")
      .select("*, accounts(name), payment_methods(name), repayment_allocations(*)")
      .eq("friend_id", id)
      .eq("user_id", auth.user.id)
      .order("received_at", { ascending: false }),
  ]);

  if (friendRes.error || !friendRes.data) {
    return NextResponse.json({ error: "Friend not found" }, { status: 404 });
  }

  return NextResponse.json({
    friend: friendRes.data,
    splits: splitsRes.data ?? [],
    repayments: repRes.data ?? [],
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const parsedId = uuidSchema.safeParse((await context.params).id);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid friend id" }, { status: 400 });
  const id = parsedId.data;
    const body = updateFriendSchema.parse(await req.json());
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.phone !== undefined) patch.phone = body.phone;
    if (body.upiVpa !== undefined) patch.upi_vpa = body.upiVpa;
    if (body.notes !== undefined) patch.notes = body.notes;
    if (body.isArchived !== undefined) {
      patch.is_archived = body.isArchived;
      patch.archived_at = body.isArchived ? new Date().toISOString() : null;
    }

    const { data, error } = await auth.supabase
      .from("friends")
      .update(patch)
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select()
      .single();

    if (error) return safeErrorResponse(error, "Failed to update friend");
    return NextResponse.json({ friend: data });
  } catch (err) {
    return safeErrorResponse(err, "Invalid friend update");
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  const parsedId = uuidSchema.safeParse((await context.params).id);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid friend id" }, { status: 400 });
  const id = parsedId.data;
  // Archive safely if friend has historical splits, otherwise delete
  const { count } = await auth.supabase
    .from("expense_splits")
    .select("id", { count: "exact", head: true })
    .eq("friend_id", id)
    .eq("user_id", auth.user.id);

  if ((count ?? 0) > 0) {
    const { data, error } = await auth.supabase
      .from("friends")
      .update({ is_archived: true, archived_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select()
      .single();
    if (error) return safeErrorResponse(error, "Failed to archive friend");
    return NextResponse.json({ archived: true, friend: data });
  }

  const { error } = await auth.supabase
    .from("friends")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);
  if (error) return safeErrorResponse(error, "Failed to delete friend");
  return NextResponse.json({ deleted: true });
}
