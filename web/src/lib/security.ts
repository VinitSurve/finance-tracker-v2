import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { z } from "zod";
import { createServerSupabase } from "./supabase/server";

export const uuidSchema = z.string().uuid();

export function sanitizePostgrestSearch(raw: string): string {
  // Strip PostgREST filter syntax characters so search terms cannot alter .or() logic
  return raw.replace(/[,().*"'\\]/g, " ").trim().slice(0, 80);
}

export type ClientChannel = "desktop-web" | "mobile-pwa" | "android-companion";

const MOBILE_UA_REGEX =
  /(iphone|ipad|ipod|blackberry|opera mini|iemobile|windows phone|android.*mobile|mobile.*safari)/i;

// Simple sliding-window rate limiter (per user+endpoint)
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key) ?? [];
  const valid = existing.filter((t) => now - t < windowMs);
  if (valid.length >= maxRequests) {
    rateBuckets.set(key, valid);
    return false;
  }
  valid.push(now);
  rateBuckets.set(key, valid);
  return true;
}

export function detectClientChannel(req: Request | NextRequest): ClientChannel {
  const h = req.headers;
  const ua = h.get("user-agent") ?? "";
  const explicit = (h.get("x-ft-client-channel") ?? "").toLowerCase();
  const chMobile = h.get("sec-ch-ua-mobile") ?? "";
  const pwaMode = (h.get("x-pwa-display-mode") ?? "").toLowerCase();

  // Native Android companion uses explicit User-Agent prefix + bearer token
  if (explicit === "android-companion" && ua.startsWith("FinanceTrackerAndroid/")) {
    return "android-companion";
  }

  if (explicit === "mobile-pwa" || pwaMode === "standalone" && MOBILE_UA_REGEX.test(ua)) {
    return "mobile-pwa";
  }

  if (chMobile === "?1" || MOBILE_UA_REGEX.test(ua)) {
    return "mobile-pwa";
  }

  return "desktop-web";
}

export function isMobileUserAgent(userAgent: string | null, secChMobile?: string | null): boolean {
  if (secChMobile === "?1") return true;
  if (!userAgent) return false;
  if (userAgent.startsWith("FinanceTrackerAndroid/")) return false;
  return MOBILE_UA_REGEX.test(userAgent);
}

export function verifyCsrfSameOrigin(req: NextRequest): boolean {
  // Bearer-authenticated Android requests are immune to browser CSRF
  if (req.headers.get("authorization")?.startsWith("Bearer ")) {
    return true;
  }
  const fetchSite = (req.headers.get("sec-fetch-site") ?? "").toLowerCase();
  if (fetchSite === "cross-site") {
    return false;
  }
  const host = req.headers.get("host");
  const origin = req.headers.get("origin");
  if (origin) {
    if (!host) return false;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = req.headers.get("referer");
  if (referer && host) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  return true;
}

export type AuthContext =
  | {
      ok: true;
      supabase: SupabaseClient;
      user: User;
      channel: ClientChannel;
    }
  | {
      ok: false;
      response: NextResponse;
    };

export async function requireAuth(
  req: NextRequest,
  opts?: { writable?: boolean; rateLimit?: { max: number; windowMs: number; bucket: string } }
): Promise<AuthContext> {
  const channel = detectClientChannel(req);

  if (opts?.writable) {
    if (!verifyCsrfSameOrigin(req)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "CSRF validation failed: cross-origin mutation rejected" },
          { status: 403 }
        ),
      };
    }

    if (channel === "mobile-pwa") {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error:
              "Mobile browser and PWA sessions are strictly read-only. Use the desktop web app or the native Android companion to modify financial records.",
            code: "MOBILE_PWA_READ_ONLY",
          },
          { status: 403 }
        ),
      };
    }
  }

  const supabase = await createServerSupabase(channel);
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (opts?.rateLimit) {
    const allowed = checkRateLimit(
      `${opts.rateLimit.bucket}:${user.id}`,
      opts.rateLimit.max,
      opts.rateLimit.windowMs
    );
    if (!allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Too many requests. Please wait a moment and try again." },
          { status: 429 }
        ),
      };
    }
  }

  return { ok: true, supabase, user, channel };
}

export function safeErrorResponse(err: unknown, fallback = "Operation failed") {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : fallback;

  // Never leak stack traces or environment internals
  const clean = message.replace(/\b(sb_secret_|gsk_|eyJ)[A-Za-z0-9._-]+\b/g, "[REDACTED]");
  const status = clean.includes("read-only") || clean.includes("denied") ? 403 : 400;
  return NextResponse.json({ error: clean || fallback }, { status });
}
