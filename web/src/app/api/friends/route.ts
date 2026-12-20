import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadDashboardSummary } from "@/lib/finance-queries";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const createFriendSchema = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(30).nullable().optional(),
  upiVpa: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const summary = await loadDashboardSummary(auth.supabase, auth.user.id);
    return NextResponse.json({ friends: summary.friends });
  } catch (err) {
    return safeErrorResponse(err, "Failed to load friends");
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = createFriendSchema.parse(await req.json());
    const { data, error } = await auth.supabase
      .from("friends")
      .insert({
        user_id: auth.user.id,
        name: body.name,
        phone: body.phone || null,
        upi_vpa: body.upiVpa || null,
        notes: body.notes || null,
      })
      .select()
      .single();

    if (error) return safeErrorResponse(error, "Failed to create friend");
    return NextResponse.json({ friend: data }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid friend payload");
  }
}
