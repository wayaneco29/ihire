"use server";

import { revalidatePath } from "next/cache";
import { ValidationError } from "yup";
import { getHrContext } from "@/lib/auth/server";
import { schoolAssignmentSchema, UNASSIGNED_SCHOOL_EVALUATOR } from "./schema";

type AssignmentActionResult = { success: boolean; message: string };

export async function assignSchoolEvaluator(input: unknown): Promise<AssignmentActionResult> {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "Human resources access is required." };

  let values;
  try {
    values = await schoolAssignmentSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return {
      success: false,
      message: error instanceof ValidationError
        ? error.errors[0] ?? "Choose a school evaluator."
        : "Choose a school evaluator.",
    };
  }

  const evaluatorId = values.evaluatorId === UNASSIGNED_SCHOOL_EVALUATOR
    ? null
    : values.evaluatorId;
  if (evaluatorId && !/^[0-9a-f-]{36}$/i.test(evaluatorId)) {
    return { success: false, message: "Choose an existing evaluator account." };
  }

  const { data, error } = await hr.supabase.rpc("assign_school_evaluator", {
    p_school_id: values.schoolId,
    p_evaluator_id: evaluatorId,
  });
  if (error) {
    const message = error.message.includes("school evaluator or DepEd employee role")
      ? "This account does not have an eligible school role."
      : error.message.includes("not registered as working at this school")
        ? "Choose an evaluator who reported working at this school during signup."
        : error.message.includes("selected school is unavailable")
          ? "This school is no longer available. Refresh and try again."
          : "The school evaluator assignment could not be saved. Refresh and try again.";
    return { success: false, message };
  }

  revalidatePath("/hr/schools");
  revalidatePath("/evaluator/evaluation-schedules");
  return {
    success: true,
    message: data
      ? evaluatorId
        ? "School evaluator assignment saved."
        : "The evaluator was removed. HR has been notified to restore coverage."
      : "This school did not have an assigned evaluator.",
  };
}
