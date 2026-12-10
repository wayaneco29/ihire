"use server";

import { revalidatePath } from "next/cache";
import { ValidationError } from "yup";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";
import { schoolRoleMemberSchema } from "./schema";

type ActionResult = { success: boolean; message: string };

export async function assignSchoolRole(input: unknown): Promise<ActionResult> {
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace?.isHead)
    return {
      success: false,
      message: "Only your School Head can manage this roster.",
    };

  let values;
  try {
    values = await schoolRoleMemberSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof ValidationError
          ? (error.errors[0] ?? "Enter valid roster details.")
          : "Enter valid roster details.",
    };
  }

  const { data, error } = await workspace.supabase.rpc(
    "set_school_role_member",
    {
      p_profile_id: values.profileId,
      p_school_role: values.schoolRole,
    },
  );
  if (error) {
    const message = error.message.includes(
      "active DepEd employee from your school",
    )
      ? "Choose an active DepEd employee from your school who has submitted a PDS."
      : "The school role assignment could not be saved. Refresh and try again.";
    return { success: false, message };
  }

  revalidatePath("/school-work/team");
  revalidatePath("/school-work");
  return {
    success: true,
    message: data
      ? "School role assigned. Pending applications were checked for new work."
      : "That staff member already has this role.",
  };
}

export async function removeSchoolRole(input: {
  profileId: string;
  schoolRole: string;
}): Promise<ActionResult> {
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace?.isHead)
    return {
      success: false,
      message: "Only your School Head can manage this roster.",
    };
  if (
    !input ||
    typeof input.profileId !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(input.profileId) ||
    typeof input.schoolRole !== "string" ||
    ![
      "DOCUMENT_REVIEWER",
      "DEMO_TEACHING_SCORER",
      "NCOI_SCORER",
      "ASSESSMENT_SCORER",
    ].includes(input.schoolRole)
  ) {
    return {
      success: false,
      message: "Choose a valid school role assignment.",
    };
  }
  const { data, error } = await workspace.supabase.rpc(
    "remove_school_role_member",
    {
      p_profile_id: input.profileId,
      p_school_role: input.schoolRole,
    },
  );
  if (error)
    return {
      success: false,
      message:
        "The school role assignment could not be removed. Refresh and try again.",
    };
  revalidatePath("/school-work/team");
  revalidatePath("/school-work");
  return {
    success: true,
    message: data
      ? "School role removed."
      : "This account did not have that role.",
  };
}
