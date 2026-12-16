"use server";

import { revalidatePath } from "next/cache";
import { ValidationError } from "yup";
import { getHrContext } from "@/lib/auth/server";
import { toPhilippineDateStartISOString } from "@/utils/philippine-time";
import { jobEvaluationScheduleSchema } from "./schema";

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

export async function saveJobEvaluationSchedule(
  jobId: unknown,
  input: unknown,
): Promise<{ success: boolean; message: string }> {
  if (typeof jobId !== "string" || !UUID_PATTERN.test(jobId)) {
    return { success: false, message: "Choose a valid job posting." };
  }

  let values;
  try {
    values = await jobEvaluationScheduleSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return {
      success: false,
      message: error instanceof ValidationError
        ? error.errors[0] ?? "Choose a future evaluation date."
        : "Choose a future evaluation date.",
    };
  }

  return updateJobEvaluationSchedule(jobId, values.scheduledAt);
}

export async function clearJobEvaluationSchedule(
  jobId: unknown,
): Promise<{ success: boolean; message: string }> {
  if (typeof jobId !== "string" || !UUID_PATTERN.test(jobId)) {
    return { success: false, message: "Choose a valid job posting." };
  }
  return updateJobEvaluationSchedule(jobId, null);
}

async function updateJobEvaluationSchedule(
  jobId: string,
  scheduledAt: string | null,
) {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "Human resources access is required." };

  const { data: changed, error } = await hr.supabase.rpc(
    "set_job_evaluation_schedule",
    {
      p_job_id: jobId,
      p_scheduled_at: scheduledAt
        ? toPhilippineDateStartISOString(scheduledAt)
        : null,
    },
  );

  if (error) {
    const message = error.message.includes("Choose a future evaluation date and time")
      ? "Choose a future evaluation date."
      : error.message.includes("Job posting was not found")
        ? "This job posting could not be found. Refresh and try again."
        : "The job evaluation schedule could not be saved. Refresh and try again.";
    return { success: false, message };
  }
  if (!changed) {
    return { success: true, message: "This job evaluation schedule is unchanged." };
  }

  revalidatePath("/hr/schedules");
  revalidatePath("/hr/postings");
  revalidatePath("/evaluator/evaluation-schedules");
  revalidatePath("/evaluator/applications/[id]", "page");
  revalidatePath("/applicant/applications");
  revalidatePath("/applicant/applications/[id]", "page");
  revalidatePath("/applicant/dashboard");
  revalidatePath("/applicant", "layout");

  return {
    success: true,
    message: scheduledAt
      ? "The job evaluation schedule was saved. Applicants and evaluators were notified."
      : "The job evaluation schedule was removed. Applicants and evaluators were notified.",
  };
}
