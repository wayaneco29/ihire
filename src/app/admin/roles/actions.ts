"use server";

import { revalidatePath } from "next/cache";
import { ValidationError } from "yup";
import { getSuperAdminContext } from "@/lib/auth/server";
import { ROLE_LABELS } from "@/constants/roles";
import { roleGrantSchema } from "./schema";

type RoleGrantResult = { success: boolean; message: string };

export async function grantAccountRole(input: unknown): Promise<RoleGrantResult> {
  const admin = await getSuperAdminContext();
  if (!admin) return { success: false, message: "Super Admin access is required." };

  let values;
  try {
    values = await roleGrantSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return {
      success: false,
      message: error instanceof ValidationError
        ? error.errors[0] ?? "Choose a valid role."
        : "Choose a valid role.",
    };
  }

  const { data, error } = await admin.supabase.rpc("grant_profile_role", {
    p_profile_id: values.profileId,
    p_role: values.role,
  });
  if (error) {
    return { success: false, message: "The account role could not be granted. Refresh and try again." };
  }
  revalidatePath("/admin/roles");
  return {
    success: true,
    message: data
      ? `${ROLE_LABELS[values.role]} access granted.`
      : `This account already has the ${ROLE_LABELS[values.role]} role.`,
  };
}

export async function revokeAccountRole(input: unknown): Promise<RoleGrantResult> {
  const admin = await getSuperAdminContext();
  if (!admin) return { success: false, message: "Super Admin access is required." };

  let values;
  try {
    values = await roleGrantSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return {
      success: false,
      message: error instanceof ValidationError
        ? error.errors[0] ?? "Choose a valid role."
        : "Choose a valid role.",
    };
  }

  const { data, error } = await admin.supabase.rpc("revoke_profile_role", {
    p_profile_id: values.profileId,
    p_role: values.role,
  });
  if (error) {
    const message = error.message.includes("retain at least one role")
      ? "Each account must keep at least one role."
      : error.message.includes("Remove this account from its school head and review rosters")
        ? "Remove this account from school head and reviewer rosters before removing the DepEd employee role."
        : error.message.includes("Reassign the School Head from HR")
          ? "HR must assign another School Head before this role can be removed."
        : error.message.includes("cannot remove your own Super Administrator role")
          ? "You cannot remove your own Super Administrator role."
          : error.message.includes("selected account is unavailable")
            ? "This account is no longer available. Refresh and try again."
            : "The account role could not be removed. Refresh and try again.";
    return { success: false, message };
  }

  revalidatePath("/admin/roles");
  return {
    success: true,
    message: data
      ? `${ROLE_LABELS[values.role]} access removed.`
      : `This account does not have the ${ROLE_LABELS[values.role]} role.`,
  };
}

export async function setDivisionAssessorActive(profileId: string, active: boolean): Promise<RoleGrantResult> {
  const admin = await getSuperAdminContext();
  if (!admin) return { success: false, message: "Super Admin access is required." };
  if (!/^[0-9a-f-]{36}$/i.test(profileId) || typeof active !== "boolean") {
    return { success: false, message: "Choose a valid assessor account." };
  }
  const { error } = await admin.supabase.rpc("set_division_assessor_active", {
    p_profile_id: profileId,
    p_active: active,
  });
  if (error) return { success: false, message: "The assessor account could not be updated. Refresh and try again." };
  revalidatePath("/admin/roles");
  return { success: true, message: active ? "Division assessor access resumed." : "Division assessor access paused." };
}
