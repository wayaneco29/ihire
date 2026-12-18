import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { UserRole } from "@/constants/roles";
import { isUserRole, ROLE_HOME } from "@/lib/auth/role-routing";
import type { Database } from "@/types/database";

const PROTECTED_AREAS: { prefix: string; role: UserRole }[] = [
  { prefix: "/applicant", role: "APPLICANT" },
  { prefix: "/document-reviewer", role: "DOCUMENT_REVIEWER" },
  { prefix: "/division-office", role: "DIVISION_ASSESSOR" },
  { prefix: "/hr", role: "HR" },
  { prefix: "/sds", role: "SDS" },
  { prefix: "/asds", role: "ASDS" },
  { prefix: "/admin", role: "SUPER_ADMIN" },
];

function copyCookies(source: NextResponse, destination: NextResponse) {
  source.cookies.getAll().forEach((cookie) => {
    destination.cookies.set(cookie);
  });
  return destination;
}

function normalizedRole(value: unknown): UserRole | null {
  if (value === "ADMIN") return "SUPER_ADMIN";
  return isUserRole(value) ? value : null;
}

export async function proxy(request: NextRequest) {
  const { url, key } = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
  if (!url || !key) {
    throw new Error("Supabase public environment variables are required in Proxy.");
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Use the same current user metadata as the server page/action guards.
  // Cached JWT roles can otherwise bounce a reviewer between home and sign-in.
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  const isSignedIn = !authError && Boolean(user);
  const pathname = request.nextUrl.pathname;
  if (pathname === "/evaluator" || pathname.startsWith("/evaluator/")) {
    return copyCookies(response, NextResponse.redirect(new URL("/role-retired", request.url)));
  }
  const roleClaim = normalizedRole(user?.app_metadata?.role);
  let role: UserRole | null = null;
  let roles: UserRole[] = [];
  let applicantHasSubmittedPds: boolean | undefined;
  let applicantSessionRejected = false;

  if (isSignedIn && user) {
    const [profileResult, rolesResult] = await Promise.all([
      supabase
      .from("profiles")
      .select("role, has_submitted_pds, is_active")
      .eq("id", user.id)
      .maybeSingle(),
      supabase.from("profile_roles").select("role").eq("profile_id", user.id),
    ]);
    role = normalizedRole(profileResult.data?.role) ?? roleClaim;
    applicantHasSubmittedPds = profileResult.data?.has_submitted_pds;
    roles = (rolesResult.data ?? [])
      .map(({ role: value }) => normalizedRole(value))
      .filter((value): value is UserRole => value !== null);
    if (role && !roles.includes(role)) roles.push(role);
    if (!roles.length && roleClaim) roles = [roleClaim];

    if (profileResult.data?.is_active === false) {
      roles = roles.filter((availableRole) => availableRole !== "DIVISION_ASSESSOR");
      if (role === "DIVISION_ASSESSOR") role = roles[0] ?? null;
    }

    if (roles.includes("DEPED_EMPLOYEE") && !roles.includes("APPLICANT")) {
      roles.push("APPLICANT");
    }
  }
  const isSchoolWorkspaceRoute = pathname === "/school-work" || pathname.startsWith("/school-work/");
  if (isSchoolWorkspaceRoute) {
    if (!isSignedIn || !user) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/";
      loginUrl.search = "";
      loginUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
      return copyCookies(response, NextResponse.redirect(loginUrl));
    }
    const { data: workspace, error: workspaceError } = await supabase.rpc("get_my_school_workspace");
    if (workspaceError || !workspace?.length) {
      return copyCookies(response, NextResponse.redirect(new URL(role ? ROLE_HOME[role] : "/", request.url)));
    }
  }
  const protectedArea = PROTECTED_AREAS.find(
    ({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  const requestedNext = request.nextUrl.searchParams.get("next") ?? "";
  const awaitingApplicantRoute = requestedNext.startsWith("/applicant");

  const isApplicantRoute = protectedArea?.role === "APPLICANT";
  if (
    isSignedIn &&
    user &&
    roles.includes("APPLICANT") &&
    (isApplicantRoute || (pathname === "/" && role === "APPLICANT"))
  ) {
    const { data: otpVerified } = await supabase.rpc("is_applicant_session_verified");
    applicantSessionRejected = !otpVerified;
  }

  if (isApplicantRoute && roles.includes("APPLICANT") && applicantSessionRejected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  if (protectedArea && (!isSignedIn || !roles.includes(protectedArea.role))) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/";
    loginUrl.search = "";
    loginUrl.searchParams.set(
      "next",
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
    );
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  const isPdsRoute =
    pathname === "/applicant/pds" || pathname.startsWith("/applicant/pds/");
  if (protectedArea?.role === "APPLICANT" && !isPdsRoute && user && !applicantSessionRejected) {
    if (applicantHasSubmittedPds === undefined) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("has_submitted_pds")
        .eq("id", user.id)
        .maybeSingle();
      applicantHasSubmittedPds = profile?.has_submitted_pds ?? false;
    }
    if (!applicantHasSubmittedPds) {
      const destination = new URL("/applicant/pds", request.url);
      return copyCookies(response, NextResponse.redirect(destination));
    }
  }

  if (
    role &&
    roles.includes(role) &&
    !applicantSessionRejected &&
    !awaitingApplicantRoute &&
    (pathname === "/" || pathname === "/register")
  ) {
    const destination = new URL(ROLE_HOME[role], request.url);
    return copyCookies(response, NextResponse.redirect(destination));
  }

  if (applicantSessionRejected && pathname === "/") return response;
  return response;
}

export const config = {
  matcher: [
    "/",
    "/register",
    "/applicant/:path*",
    "/evaluator/:path*",
    "/school-work/:path*",
    "/document-reviewer/:path*",
    "/division-office/:path*",
    "/hr/:path*",
    "/sds/:path*",
    "/asds/:path*",
    "/admin/:path*",
  ],
};
