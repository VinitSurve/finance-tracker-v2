import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "finance-tracker-2.0",
    timestamp: new Date().toISOString(),
  });
}
