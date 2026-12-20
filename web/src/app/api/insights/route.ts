import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadDashboardSummary } from "@/lib/finance-queries";
import { requireAuth, safeErrorResponse } from "@/lib/security";

const insightsSchema = z.object({
  question: z.string().trim().max(300).optional(),
});

/**
 * Optional Groq AI insights endpoint.
 * Privacy boundary: ONLY sends sanitized aggregated category/month totals — NEVER raw SMS, bank IDs, account suffixes, or payment refs.
 * AI NEVER writes transactions or computes authoritative balances.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, {
    rateLimit: { max: 15, windowMs: 60_000, bucket: "groq_insights" },
  });
  if (!auth.ok) return auth.response;

  let body: z.infer<typeof insightsSchema>;
  try {
    body = insightsSchema.parse(await req.json().catch(() => ({})));
  } catch (err) {
    return safeErrorResponse(err, "Invalid insights query");
  }
  const summary = await loadDashboardSummary(auth.supabase, auth.user.id);

  // Strictly aggregated, anonymized payload (no account suffixes, no UPI refs, no raw SMS, no friend phones/VPAs)
  const aggregatedPayload = {
    currency: "INR",
    combinedBalance: summary.totals.combinedBalance,
    incomeThisMonth: summary.totals.incomeThisMonth,
    personalSpendingThisMonth: summary.totals.personalSpendingThisMonth,
    familyFundedSpendingThisMonth: summary.totals.familyFundedSpendingThisMonth,
    outstandingFriendReceivables: summary.totals.outstandingReceivables,
    repaymentsReceivedThisMonth: summary.totals.repaymentsReceivedThisMonth,
    savingsRatePct: summary.totals.savingsRatePct,
    topCategories: summary.categoryDistribution.slice(0, 6).map((c) => ({
      category: c.name,
      personalAmount: c.personalAmount,
      familyFundedAmount: c.familyFundedAmount,
    })),
    monthlyTrend: summary.monthlyTrend,
  };

  const deterministicFallback = buildDeterministicInsights(summary);
  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";

  if (!apiKey) {
    return NextResponse.json({
      source: "deterministic-fallback",
      available: false,
      insights: deterministicFallback,
      answer: body.question
        ? "Groq AI is not configured; deterministic ledger summary is shown above."
        : null,
    });
  }

  try {
    const prompt = body.question
      ? `Answer the user's personal finance question concisely in INR using ONLY these aggregated ledger metrics (do not invent numbers):\n${JSON.stringify(aggregatedPayload)}\n\nQuestion: ${body.question}`
      : `Provide 3 concise, practical observations (unusual spending, category concentration, and savings/receivable health) in INR using ONLY these aggregated ledger metrics. Return plain text bullet points:\n${JSON.stringify(aggregatedPayload)}`;

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 350,
        messages: [
          {
            role: "system",
            content:
              "You are a concise personal finance analyst for an Indian user (INR ₹). Never invent figures; rely strictly on provided aggregated numbers. Keep response under 150 words.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      return NextResponse.json({
        source: "deterministic-fallback",
        available: false,
        insights: deterministicFallback,
        answer: body.question
          ? "AI service is temporarily unavailable. Deterministic metrics remain fully active."
          : null,
      });
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim();

    if (!text) {
      return NextResponse.json({
        source: "deterministic-fallback",
        available: false,
        insights: deterministicFallback,
        answer: null,
      });
    }

    return NextResponse.json({
      source: "groq",
      model,
      available: true,
      insights: text.split("\n").filter((l) => l.trim().length > 0),
      answer: body.question ? text : null,
    });
  } catch {
    return NextResponse.json({
      source: "deterministic-fallback",
      available: false,
      insights: deterministicFallback,
      answer: body.question
        ? "Groq request timed out; showing deterministic ledger insights instead."
        : null,
    });
  }
}

function buildDeterministicInsights(summary: Awaited<ReturnType<typeof loadDashboardSummary>>): string[] {
  const lines: string[] = [];
  const personal = Number(summary.totals.personalSpendingThisMonth);
  const fam = Number(summary.totals.familyFundedSpendingThisMonth);
  const rec = Number(summary.totals.outstandingReceivables);

  if (summary.categoryDistribution[0]) {
    const top = summary.categoryDistribution[0];
    lines.push(
      `Top spending category this month: ${top.name} (₹${top.totalAmount}).`
    );
  }
  if (fam > 0) {
    lines.push(
      `Family-funded purchases total ₹${fam.toFixed(2)} this month and are kept separate from your personal spending of ₹${personal.toFixed(2)}.`
    );
  }
  if (rec > 0) {
    lines.push(
      `You have ₹${rec.toFixed(2)} in outstanding friend receivables across ${summary.friends.filter((f) => Number(f.outstanding) > 0).length} friend(s).`
    );
  }
  if (lines.length === 0) {
    lines.push("Your ledger is balanced. Record daily expenses or reconcile at 8:15 PM IST to build monthly insights.");
  }
  return lines;
}
