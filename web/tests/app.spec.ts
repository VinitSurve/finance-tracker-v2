import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

function loadEnvLocal(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}

const env = loadEnvLocal();
const SUPABASE_URL = process.env.SUPABASE_URL ?? env.SUPABASE_URL ?? "";
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SECRET_KEY ?? "";

test.describe("Finance Tracker 2.0 — Full UI & Mobile PWA Read-Only E2E", () => {
  const testEmail = `ft_e2e_${Date.now()}@example.com`;
  const testPass = "E2ePassword!2026#FT";
  let testUserId = "";

  test.beforeAll(async () => {
    const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const res = await admin.auth.admin.createUser({
      email: testEmail,
      password: testPass,
      email_confirm: true,
      user_metadata: { display_name: "E2E Owner" },
    });
    if (res.error || !res.data.user) throw new Error(res.error?.message || "User creation failed");
    testUserId = res.data.user.id;
  });

  test.afterAll(async () => {
    if (testUserId) {
      const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      await admin.auth.admin.deleteUser(testUserId);
    }
  });

  test("unauthenticated redirect, sign in, onboarding opening balances, all 13 routes, and desktop write + insights", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);

    // Sign in
    await page.getByPlaceholder("you@example.com").fill(testEmail);
    await page.getByPlaceholder("Minimum 6 characters").fill(testPass);
    await page.locator("form").getByRole("button", { name: "Sign In" }).click();

    // Redirects to onboarding
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 });
    await expect(page.getByText("₹5,379.84")).toBeVisible();
    await page.getByRole("button", { name: /Confirm & Initialize Ledger/i }).click();

    // Dashboard renders exact balances
    await expect(page).toHaveURL("http://127.0.0.1:3100/", { timeout: 15000 });
    await expect(page.getByText("₹5,379.84").first()).toBeVisible();
    await expect(page.getByText("₹2,498.84").first()).toBeVisible();
    await expect(page.getByText("₹281.00").first()).toBeVisible();
    await expect(page.getByText("₹2,600.00").first()).toBeVisible();

    // Verify all routes render cleanly without errors
    const routes = [
      "/accounts",
      "/transactions",
      "/transactions/new",
      "/shared-expenses",
      "/friends",
      "/family",
      "/budgets",
      "/analytics",
      "/goals",
      "/recurring",
      "/reconciliation",
      "/settings",
    ];
    for (const r of routes) {
      await page.goto(r);
      await expect(page.locator("h1")).toBeVisible();
    }

    // Add a friend & check profile
    await page.goto("/friends");
    await page.getByPlaceholder("Friend name (e.g. Swapnil)").fill("Swapnil");
    await page.getByRole("button", { name: "Add Friend" }).click();
    await expect(page.getByText("Swapnil")).toBeVisible({ timeout: 10000 });

    // Check Groq/deterministic insights button on Dashboard
    await page.goto("/");
    await page.getByRole("button", { name: "Generate Monthly Insights" }).click();
    await expect(page.locator("ul li").first()).toBeVisible({ timeout: 15000 });

    // Ensure no secret keys appear anywhere in page HTML
    const html = await page.content();
    expect(html).not.toContain("sb_secret_");
    expect(html).not.toContain("gsk_");
    expect(errors).toEqual([]);
  });

  test("mobile browser / PWA is strictly read-only at UI and API levels", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      isMobile: true,
    });
    const page = await context.newPage();

    await page.goto("/login");
    await page.getByPlaceholder("you@example.com").fill(testEmail);
    await page.getByPlaceholder("Minimum 6 characters").fill(testPass);
    await page.locator("form").getByRole("button", { name: "Sign In" }).click();

    await expect(page).toHaveURL("http://127.0.0.1:3100/", { timeout: 15000 });
    await expect(page.getByText(/Mobile PWA Read-Only Mode/i)).toBeVisible();

    // Direct API mutation from mobile browser must be rejected with 403!
    const status = await page.evaluate(async () => {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Blocked Mobile Write" }),
      });
      return res.status;
    });
    expect(status).toBe(403);

    await context.close();
  });
});
