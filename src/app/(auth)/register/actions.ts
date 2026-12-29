"use server";

import { ValidationError } from "yup";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { normalizePhilippinePhone } from "@/lib/auth/phone-number";
import { getSessionIdFromAccessToken } from "@/lib/auth/session-token";
import {
  toTotpQrCodeDataUrl,
  TOTP_ISSUER,
} from "@/lib/auth/totp-qr-code";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicConfig } from "@/lib/supabase/env";
import type { Database } from "@/types/database";
import { registerSchema } from "./schema";

function messageFor(error: unknown) {
  return error instanceof ValidationError
    ? (error.errors[0] ?? "Check the registration details.")
    : "Check the registration details.";
}

async function isActiveWorkSchool(
  admin: ReturnType<typeof createAdminClient>,
  schoolId: string | null | undefined,
) {
  if (!schoolId) return false;
  const { data, error } = await admin
    .from("schools")
    .select("id")
    .eq("id", schoolId)
    .eq("is_active", true)
    .maybeSingle();
  return !error && Boolean(data);
}

async function isActiveCurrentPosition(
  admin: ReturnType<typeof createAdminClient>,
  positionId: string | null | undefined,
) {
  if (!positionId) return false;
  const { data, error } = await admin
    .from("positions")
    .select("id")
    .eq("id", positionId)
    .eq("is_active", true)
    .maybeSingle();
  return !error && Boolean(data);
}

export async function createApplicantAccount(input: unknown) {
  let values;
  try {
    values = await registerSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return { success: false as const, message: messageFor(error) };
  }
  const admin = createAdminClient();
  if (
    values.isDepedEmployee &&
    !(await isActiveWorkSchool(admin, values.workSchoolId))
  ) {
    return {
      success: false as const,
      message: "Choose an active school from the directory.",
    };
  }
  if (
    values.isDepedEmployee &&
    !(await isActiveCurrentPosition(admin, values.currentPositionId))
  ) {
    return {
      success: false as const,
      message: "Choose an active position from HR's list.",
    };
  }
  const phoneNumber = normalizePhilippinePhone(values.phoneNumber);
  if (!phoneNumber) {
    return {
      success: false as const,
      message: "Enter a valid Philippine mobile number after +63.",
    };
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email: values.email,
    password: values.password,
    email_confirm: true,
    app_metadata: {
      role: "APPLICANT",
      phone_number: phoneNumber,
      is_deped_employee: values.isDepedEmployee,
      work_school_id: values.isDepedEmployee
        ? (values.workSchoolId ?? null)
        : null,
      current_position_id: values.isDepedEmployee
        ? (values.currentPositionId ?? null)
        : null,
    },
  });

  if (error) {
    console.error("Applicant account creation failed.", error.message);
    return {
      success: false as const,
      message:
        "We could not create the account. Check the details and try again.",
    };
  }

  const accountReady = {
    success: true as const,
    step: "READY" as const,
    redirectTo: null,
    message:
      "Your account is ready. Sign in to set up Google Authenticator before opening your applicant dashboard.",
  };
  try {
    const { url, key } = getSupabasePublicConfig();
    const client = createSupabaseClient<Database>(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const { data, error: loginError } = await client.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });
    if (
      loginError ||
      !data.session ||
      !data.user ||
      data.user.id !== created.user?.id
    ) {
      return accountReady;
    }
    const session = getSessionIdFromAccessToken(data.session.access_token);
    if (!session || session.userId !== data.user.id) return accountReady;

    const { data: factor, error: factorError } = await client.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Google Authenticator",
      issuer: TOTP_ISSUER,
    });
    if (factorError || factor.type !== "totp") return accountReady;
    return {
      success: true as const,
      step: "SETUP" as const,
      message:
        "Scan this QR code with Google Authenticator, then confirm the six-digit code to finish setting up your account.",
      session: {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        userId: data.user.id,
      },
      factorId: factor.id,
      qrCode: toTotpQrCodeDataUrl(factor.totp.qr_code),
      secret: factor.totp.secret,
    };
  } catch {
    return accountReady;
  }
}
