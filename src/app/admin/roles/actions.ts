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
