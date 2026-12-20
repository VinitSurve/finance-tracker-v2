import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const personSchema = z.object({
  name: z.string().trim().min(1).max(80),
  relationship: z.enum(["MOTHER", "FATHER", "BROTHER", "FAMILY", "OTHER"]).default("FAMILY"),
  notes: z.string().trim().max(250).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("people")
    .select("*")
    .eq("user_id", auth.user.id)
    .is("archived_at", null)
    .order("name");

  if (error) return safeErrorResponse(error, "Failed to load people");
  return NextResponse.json({ people: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { writable: true });
  if (!auth.ok) return auth.response;

  try {
    const body = personSchema.parse(await req.json());
    const { data, error } = await auth.supabase
      .from("people")
      .insert({
        user_id: auth.user.id,
        name: body.name,
        relationship: body.relationship,
        notes: body.notes ?? null,
      })
      .select()
      .single();

    if (error) return safeErrorResponse(error, "Failed to create person");
    return NextResponse.json({ person: data }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid person payload");
  }
}
