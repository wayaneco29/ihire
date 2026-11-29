"use client";

import { useCallback, useEffect, type ReactNode } from "react";
import { message } from "antd";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

const PDS_PATH = "/applicant/pds";
const PDS_REQUIRED_MESSAGE =
  "Complete your PDS first before you can navigate to another page.";

export function ApplicantPdsNavigationGuard({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { hasSubmittedPds, loading, role } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const requiresPds = !loading && role === "APPLICANT" && !hasSubmittedPds;
  const isBlockedRoute = requiresPds && pathname !== PDS_PATH;

  const showPdsRequiredMessage = useCallback(() => {
    message.warning(PDS_REQUIRED_MESSAGE);
  }, []);

  useEffect(() => {
    if (!isBlockedRoute) return;

    showPdsRequiredMessage();
    router.replace(PDS_PATH);
  }, [isBlockedRoute, router, showPdsRequiredMessage]);

  useEffect(() => {
    if (!requiresPds) return;

    function blockNavigation(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (!(event.target instanceof Element)) return;

      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link) return;

      const destination = new URL(link.href, window.location.href);
      if (
        destination.origin !== window.location.origin ||
        destination.pathname === PDS_PATH
      ) {
        return;
      }

      event.preventDefault();
      showPdsRequiredMessage();
    }

    document.addEventListener("click", blockNavigation, true);
    return () => document.removeEventListener("click", blockNavigation, true);
  }, [requiresPds, showPdsRequiredMessage]);

  if (isBlockedRoute) {
    return (
      <div className="sr-only" role="status">
        Redirecting to your Personal Data Sheet.
      </div>
    );
  }

  return children;
}
