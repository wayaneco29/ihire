"use server";

import { revalidatePath } from "next/cache";
import { ValidationError } from "yup";
import { getHrContext } from "@/lib/auth/server";
import { schoolHeadAssignmentSchema, UNASSIGNED_SCHOOL_HEAD } from "./schema";

type AssignmentActionResult = { success: boolean; message: string };

export async function assignSchoolHead(input: unknown): Promise<AssignmentActionResult> {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "Human resources access is required." };

  let values;
  try {
    values = await schoolHeadAssignmentSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return {
      success: false,
      message: error instanceof ValidationError
        ? error.errors[0] ?? "Choose a School Head."
        : "Choose a School Head.",
    };
  }

  const headProfileId = values.headId === UNASSIGNED_SCHOOL_HEAD ? null : values.headId;
  const { data, error } = await hr.supabase.rpc("assign_school_head", {
    p_school_id: values.schoolId,
    p_head_profile_id: headProfileId,
  });
  if (error) {
    const message = error.message.includes("submitted PDS")
      ? "Choose a DepEd employee from this school who has submitted a PDS."
      : error.message.includes("active DepEd employee assigned to this school")
      ? "Choose an active DepEd employee whose work school matches this school."
      : error.message.includes("selected school")
        ? "This school or account is no longer available. Refresh and try again."
        : "The School Head assignment could not be saved. Refresh and try again.";
    return { success: false, message };
  }

  revalidatePath("/hr/schools");
  return {
    success: true,
    message: headProfileId
      ? "School Head assignment saved."
      : data
        ? "School Head removed from this school."
        : "This school did not have an assigned School Head.",
  };
}
