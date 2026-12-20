import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const onboardingSchema = z.object({
  openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bankBalance: z.number().min(0).max(100000000).default(2498.84),
  walletBalance: z.number().min(0).max(100000000).default(281.0),
  piggyBalance: z.number().min(0).max(100000000).default(2600.0),
  displayName: z.string().trim().min(1).max(80).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, {
    writable: true,
    rateLimit: { max: 10, windowMs: 60_000, bucket: "onboarding" },
  });
  if (!auth.ok) return auth.response;

  try {
    const body = onboardingSchema.parse(await req.json());
    const { data, error } = await auth.supabase.rpc("rpc_initialize_onboarding", {
      p_opening_date: body.openingDate,
      p_bank_balance: body.bankBalance,
      p_wallet_balance: body.walletBalance,
      p_piggy_balance: body.piggyBalance,
      p_display_name: body.displayName ?? null,
      p_actor_source: auth.channel === "android-companion" ? "ANDROID" : "WEB",
    });

    if (error) return safeErrorResponse(error, "Onboarding failed");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "Invalid onboarding payload");
  }
}
