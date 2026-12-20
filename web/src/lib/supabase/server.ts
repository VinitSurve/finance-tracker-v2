import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseJsClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";

export async function createServerSupabase(clientChannelHeader?: string): Promise<SupabaseClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Missing Supabase URL or publishable key");
  }

  const headerStore = await headers();
  const authHeader = headerStore.get("authorization");

  // Support Bearer token authentication for the native Android companion
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const channel = clientChannelHeader ?? headerStore.get("x-ft-client-channel") ?? "android-companion";
    const ua = headerStore.get("user-agent") ?? "FinanceTrackerAndroid/2.0";
    return createSupabaseJsClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
          "x-ft-client-channel": channel,
          "user-agent": ua,
        },
      },
    });
  }

  const cookieStore = await cookies();
  const detectedChannel = clientChannelHeader ?? headerStore.get("x-ft-client-channel") ?? "desktop-web";

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Safe to ignore in Server Components
        }
      },
    },
    global: {
      headers: {
        "x-ft-client-channel": detectedChannel,
      },
    },
  });
}
