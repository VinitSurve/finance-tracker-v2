import { NextRequest, NextResponse } from "next/server";
import { loadDashboardSummary } from "@/lib/finance-queries";
import { requireAuth, safeErrorResponse } from "@/lib/security";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const summary = await loadDashboardSummary(auth.supabase, auth.user.id);
    return NextResponse.json({
      ...summary,
      clientChannel: auth.channel,
      isReadOnly: auth.channel === "mobile-pwa",
    });
  } catch (err) {
    return safeErrorResponse(err, "Failed to load dashboard");
  }
}
