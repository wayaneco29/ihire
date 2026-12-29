"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSessionIdFromAccessToken } from "@/lib/auth/session-token";
import {
  toTotpQrCodeDataUrl,
  TOTP_ISSUER,
} from "@/lib/auth/totp-qr-code";
import { ROLE_HOME } from "@/lib/auth/role-routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig } from "@/lib/supabase/env";
import type { Database } from "@/types/database";

type LoginSessionInput = {
  accessToken: string;
  refreshToken: string;
  userId: string;
};

type LoginStartResult =
  | { success: true; step: "STAFF"; redirectTo: string }
  | ({ success: true; step: "SETUP" } & LoginSessionInput)
  | ({ success: true; step: "TOTP"; factorId: string } & LoginSessionInput)
  | { success: false; message: string };

type ApplicantLoginContext = {
  admin: ReturnType<typeof createAdminClient>;
  sessionId: string;
};

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function isLoginSessionInput(value: unknown): value is LoginSessionInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const input = value as Partial<LoginSessionInput>;
  return (
    isUuid(input.userId) &&
    typeof input.accessToken === "string" &&
    input.accessToken.length > 20 &&
    typeof input.refreshToken === "string" &&
    // Refresh tokens are opaque; Supabase validates them, not their length.
    input.refreshToken.trim().length > 0
  );
}

async function passwordSession(email: string, password: string) {
  const { url, key } = getSupabasePublicConfig();
  const client = createSupabaseClient<Database>(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error || !data.session || !data.user) return null;
  return { client, user: data.user, session: data.session };
}

async function getApplicantLoginContext(
  input: unknown,
): Promise<ApplicantLoginContext | null> {
  if (!isLoginSessionInput(input)) return null;
  const tokenSession = getSessionIdFromAccessToken(input.accessToken);
  if (!tokenSession || tokenSession.userId !== input.userId) return null;

  const admin = createAdminClient();
  const { data: authUser, error: userError } = await admin.auth.getUser(
    input.accessToken,
  );
  if (userError || authUser.user?.id !== input.userId) return null;

  const [profileResult, applicantResult, employeeResult] = await Promise.all([
    admin
      .from("profiles")
      .select("id, role")
      .eq("id", input.userId)
      .maybeSingle(),
    admin
      .from("profile_roles")
      .select("role")
      .eq("profile_id", input.userId)
      .eq("role", "APPLICANT")
      .maybeSingle(),
    admin
      .from("profile_roles")
      .select("role")
      .eq("profile_id", input.userId)
      .eq("role", "DEPED_EMPLOYEE")
      .maybeSingle(),
  ]);
  const profile = profileResult.data;
  const hasApplicantRole = Boolean(applicantResult.data || employeeResult.data);
  if (
    profileResult.error ||
    applicantResult.error ||
    employeeResult.error ||
    !profile ||
    (!hasApplicantRole &&
      profile.role !== "APPLICANT" &&
      profile.role !== "DEPED_EMPLOYEE")
  ) {
    return null;
  }

  return { admin, sessionId: tokenSession.sessionId };
}

async function createSessionClient(input: LoginSessionInput) {
  const { url, key } = getSupabasePublicConfig();
  const client = createSupabaseClient<Database>(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  const { error } = await client.auth.setSession({
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
  });
  return error ? null : client;
}

export async function beginLogin(
  email: string,
  password: string,
): Promise<LoginStartResult> {
  if (
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== "string" ||
    password.length < 1 ||
    password.length > 256
  ) {
    return { success: false, message: "The email or password is incorrect." };
  }
  const signedIn = await passwordSession(email, password);
  if (!signedIn)
    return { success: false, message: "The email or password is incorrect." };

  const admin = createAdminClient();
  const { data: profile, error } = await admin
    .from("profiles")
    .select("id, role, is_active")
    .eq("id", signedIn.user.id)
    .maybeSingle();
  if (error || !profile)
    return {
      success: false,
      message: "The account could not be loaded. Try again.",
    };
  const [applicantMembership, depedEmployeeMembership] = await Promise.all([
    admin
      .from("profile_roles")
      .select("role")
      .eq("profile_id", profile.id)
      .eq("role", "APPLICANT")
      .maybeSingle(),
    admin
      .from("profile_roles")
      .select("role")
      .eq("profile_id", profile.id)
      .eq("role", "DEPED_EMPLOYEE")
      .maybeSingle(),
  ]);
  if (applicantMembership.error || depedEmployeeMembership.error) {
    return {
      success: false,
      message: "The account could not be loaded. Try again.",
    };
  }
  const hasApplicantRole = Boolean(
    applicantMembership.data || depedEmployeeMembership.data,
  ) || profile.role === "APPLICANT" || profile.role === "DEPED_EMPLOYEE";

  if (!hasApplicantRole) {
    let role: string = profile.role === "ADMIN" ? "SUPER_ADMIN" : profile.role;
    if (role === "DIVISION_ASSESSOR" && !profile.is_active) {
      const { data: memberships, error: membershipError } = await admin
        .from("profile_roles")
        .select("role")
        .eq("profile_id", profile.id)
        .neq("role", "DIVISION_ASSESSOR");
      if (membershipError)
        return {
          success: false,
          message: "The account could not be loaded. Try again.",
        };
      role =
        memberships
          ?.map((membership) => membership.role)
          .find(
            (availableRole) =>
              availableRole in ROLE_HOME && availableRole !== "EVALUATOR",
          ) ?? "";
      if (!role)
        return {
          success: false,
          message: "Division Office assessor access is paused. Contact Super Admin.",
        };
    }
    const serverClient = await createClient();
    const { error: sessionError } = await serverClient.auth.setSession({
      access_token: signedIn.session.access_token,
      refresh_token: signedIn.session.refresh_token,
    });
    if (sessionError)
      return {
        success: false,
        message: "Sign in could not be completed. Try again.",
      };
    const redirectTo =
      role in ROLE_HOME ? ROLE_HOME[role as keyof typeof ROLE_HOME] : "/";
    return { success: true, step: "STAFF", redirectTo };
  }

  const { data: factors, error: factorError } =
    await signedIn.client.auth.mfa.listFactors();
  if (factorError) {
    return {
      success: false,
      message: "Authenticator sign-in is temporarily unavailable. Try again.",
    };
  }
  const factor = factors.totp[0];
  const session = {
    accessToken: signedIn.session.access_token,
    refreshToken: signedIn.session.refresh_token,
    userId: profile.id,
  };
  return factor
    ? { success: true, step: "TOTP", factorId: factor.id, ...session }
    : { success: true, step: "SETUP", ...session };
}

export async function beginApplicantTotpEnrollment(input: LoginSessionInput) {
  if (!isLoginSessionInput(input))
    return { success: false as const, message: "Sign in again to continue." };
  const context = await getApplicantLoginContext(input);
  if (!context)
    return { success: false as const, message: "Sign in again to continue." };
  const client = await createSessionClient(input);
  if (!client)
    return { success: false as const, message: "Sign in again to continue." };

  const { data: factors, error: factorsError } =
    await client.auth.mfa.listFactors();
  if (factorsError) {
    return {
      success: false as const,
      message: "Authenticator setup is temporarily unavailable. Try again.",
    };
  }
  const existingFactor = factors.totp[0];
  if (existingFactor) {
    return {
      success: true as const,
      step: "TOTP" as const,
      factorId: existingFactor.id,
    };
  }

  for (const factor of factors.all) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      const { error } = await client.auth.mfa.unenroll({ factorId: factor.id });
      if (error) {
        return {
          success: false as const,
          message: "A previous authenticator setup could not be cleared. Try again.",
        };
      }
    }
  }

  const { data, error } = await client.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Google Authenticator",
    issuer: TOTP_ISSUER,
  });
  if (error || data.type !== "totp") {
    return {
      success: false as const,
      message: "Authenticator setup is temporarily unavailable. Try again.",
    };
  }
  return {
    success: true as const,
    step: "SETUP" as const,
    factorId: data.id,
    qrCode: toTotpQrCodeDataUrl(data.totp.qr_code),
    secret: data.totp.secret,
  };
}

export async function verifyApplicantTotp(
  input: LoginSessionInput & { factorId: string; code: string },
) {
  if (
    !isLoginSessionInput(input) ||
    !isUuid(input.factorId) ||
    typeof input.code !== "string" ||
    !/^\d{6}$/.test(input.code)
  ) {
    return {
      success: false as const,
      message: "Enter the six-digit code from your authenticator app.",
    };
  }
  const context = await getApplicantLoginContext(input);
  if (!context)
    return { success: false as const, message: "Sign in again to continue." };
  const client = await createSessionClient(input);
  if (!client)
    return { success: false as const, message: "Sign in again to continue." };

  const { data: factors, error: factorsError } =
    await client.auth.mfa.listFactors();
  const factor = factorsError
    ? null
    : factors.all.find(
        (candidate) =>
          candidate.id === input.factorId && candidate.factor_type === "totp",
      );
  if (!factor) {
    return {
      success: false as const,
      message: "That authenticator could not be verified. Start sign in again.",
    };
  }

  const { data: verifiedSession, error: verifyError } =
    await client.auth.mfa.challengeAndVerify({
      factorId: input.factorId,
      code: input.code,
    });
  if (verifyError) {
    const codeMismatch = verifyError.code === "mfa_verification_failed";
    return {
      success: false as const,
      message: codeMismatch
        ? factor.status === "unverified"
          ? "Use a fresh code from the QR shown in this setup. If you restarted setup, scan it again. Set your phone's date and time to automatic."
          : "Use a fresh code for this account in Google Authenticator. Set your phone's date and time to automatic."
        : verifyError.code === "over_request_rate_limit"
          ? "Too many verification attempts. Wait a moment before trying again."
          : verifyError.code === "mfa_challenge_expired"
            ? "Verification expired. Enter a fresh authenticator code and try again."
            : "Authenticator verification is temporarily unavailable. Please try again.",
    };
  }
  const session = getSessionIdFromAccessToken(verifiedSession.access_token);
  const { data: assurance, error: assuranceError } =
    await client.auth.mfa.getAuthenticatorAssuranceLevel(
      verifiedSession.access_token,
    );
  if (
    !session ||
    session.userId !== input.userId ||
    assuranceError ||
    assurance.currentLevel !== "aal2"
  ) {
    return {
      success: false as const,
      message: "Authenticator verification did not complete. Please sign in again.",
    };
  }

  const { error: authorizeError } = await context.admin.rpc(
    "authorize_applicant_session",
    {
      p_user_id: input.userId,
      p_session_id: session.sessionId,
    },
  );
  if (authorizeError) {
    return {
      success: false as const,
      message: "The verified sign in could not be completed. Try again.",
    };
  }
  const serverClient = await createClient();
  const { error: sessionError } = await serverClient.auth.setSession({
    access_token: verifiedSession.access_token,
    refresh_token: verifiedSession.refresh_token,
  });
  if (sessionError) {
    return {
      success: false as const,
      message: "The verified sign in could not be completed. Try again.",
    };
  }
  return { success: true as const, redirectTo: ROLE_HOME.APPLICANT };
}
