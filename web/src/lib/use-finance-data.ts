"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { DashboardSummary } from "./finance-queries";

const OFFLINE_CACHE_KEY = "ft_v2_dashboard_cache";

export interface DashboardResponse extends DashboardSummary {
  clientChannel?: "desktop-web" | "mobile-pwa" | "android-companion";
  isReadOnly?: boolean;
}

export function useFinanceData() {
  const router = useRouter();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const json = (await res.json()) as DashboardResponse;
      if (json.profile && !json.profile.onboarding_completed) {
        router.replace("/onboarding");
        return;
      }
      setData(json);
      setIsOffline(false);
      setCachedAt(json.fetchedAt);
      try {
        localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(json));
      } catch {
        // Ignore storage quota errors
      }
    } catch (err) {
      setIsOffline(typeof navigator !== "undefined" ? !navigator.onLine : false);
      try {
        const cached = localStorage.getItem(OFFLINE_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as DashboardResponse;
          setData(parsed);
          setCachedAt(parsed.fetchedAt);
          setError("Showing cached offline snapshot. Live sync paused.");
          return;
        }
      } catch {
        // Ignore corrupt cache
      }
      setError(err instanceof Error ? err.message : "Failed to load financial data");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      refresh();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refresh]);

  return { data, loading, error, isOffline, cachedAt, refresh };
}
