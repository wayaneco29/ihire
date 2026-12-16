"use client";

import { useEffect, useRef, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNotifications } from "@/context/NotificationContext";

export function ApplicantWorkspaceRefresh() {
  const pathname = usePathname();
  const router = useRouter();
  const { refreshNotifications } = useNotifications();
  const [pending, startTransition] = useTransition();
  const pendingRef = useRef(false);

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  useEffect(() => {
    let lastRefresh = 0;
    let notificationsPending = false;

    function refresh() {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      if (pendingRef.current || Date.now() - lastRefresh < 5_000) return;
      // Preserve PDS editing and in-progress upload/dialog interactions.
      if (
        pathname === "/applicant/pds" ||
        document.activeElement?.closest("input, textarea, select, [contenteditable=true]") ||
        document.querySelector('[role="dialog"], [aria-busy="true"]')
      ) return;

      lastRefresh = Date.now();
      startTransition(() => router.refresh());
      if (!notificationsPending) {
        notificationsPending = true;
        void refreshNotifications().finally(() => { notificationsPending = false; });
      }
    }

    const initial = window.setTimeout(refresh, 0);
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [pathname, router, refreshNotifications]);

  return null;
}
