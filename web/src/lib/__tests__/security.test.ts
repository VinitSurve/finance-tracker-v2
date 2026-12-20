import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { sanitizeCsvCell } from "../export";
import {
  detectClientChannel,
  safeErrorResponse,
  sanitizePostgrestSearch,
  uuidSchema,
  verifyCsrfSameOrigin,
} from "../security";

describe("Security Controls & Input Sanitization", () => {
  it("strips PostgREST filter injection characters from search terms", () => {
    expect(sanitizePostgrestSearch("milk,id.neq.0,description.ilike.%")).toBe("milk id neq 0 description ilike %");
    expect(sanitizePostgrestSearch("chirag(medical)")).toBe("chirag medical");
  });

  it("neutralizes CSV formula injection payloads", () => {
    expect(sanitizeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(sanitizeCsvCell("+1234")).toBe("'+1234");
    expect(sanitizeCsvCell("-100")).toBe("'-100");
    expect(sanitizeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell("Normal Coffee")).toBe("Normal Coffee");
  });

  it("validates UUID route parameters strictly", () => {
    expect(uuidSchema.safeParse("550e8400-e29b-41d4-a716-446655440000").success).toBe(true);
    expect(uuidSchema.safeParse("not-a-uuid; DROP TABLE").success).toBe(false);
  });

  it("enforces same-origin & Sec-Fetch-Site CSRF protection for cookie sessions", () => {
    const sameOriginReq = new NextRequest("http://localhost:3000/api/transactions", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "sec-fetch-site": "same-origin",
      },
    });
    expect(verifyCsrfSameOrigin(sameOriginReq)).toBe(true);

    const crossOriginReq = new NextRequest("http://localhost:3000/api/transactions", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
      },
    });
    expect(verifyCsrfSameOrigin(crossOriginReq)).toBe(false);

    const crossSiteFetchMetadata = new NextRequest("http://localhost:3000/api/transactions", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(verifyCsrfSameOrigin(crossSiteFetchMetadata)).toBe(false);
  });

  it("identifies mobile browser/PWA vs native Android companion vs desktop web", () => {
    const mobileBrowser = new NextRequest("http://localhost:3000/api/friends", {
      headers: {
        "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148",
      },
    });
    expect(detectClientChannel(mobileBrowser)).toBe("mobile-pwa");

    const nativeAndroid = new NextRequest("http://localhost:3000/api/friends", {
      headers: {
        "user-agent": "FinanceTrackerAndroid/2.0",
        "x-ft-client-channel": "android-companion",
      },
    });
    expect(detectClientChannel(nativeAndroid)).toBe("android-companion");

    const desktop = new NextRequest("http://localhost:3000/api/friends", {
      headers: {
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      },
    });
    expect(detectClientChannel(desktop)).toBe("desktop-web");
  });

  it("redacts sensitive token prefixes from error responses", async () => {
    const res = safeErrorResponse(new Error("Leaked sb_secret_abc123456 and gsk_xyz987654"));
    const body = await res.json();
    expect(body.error).not.toContain("sb_secret_abc123456");
    expect(body.error).not.toContain("gsk_xyz987654");
    expect(body.error).toContain("[REDACTED]");
  });
});
