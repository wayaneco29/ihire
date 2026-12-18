"use server";

import { revalidatePath } from "next/cache";
import { getApplicantContext } from "@/lib/auth/server";
import { ValidationError } from "yup";
import { applicationSchema, type ApplicationValues } from "./schema";

type ApplyResult =
  | { success: true; applicationIds: string[] }
  | { success: false; message: string };

export async function applyToJob(
  jobId: string,
  input: unknown,
  expectedPdsVersionId?: string,
): Promise<ApplyResult> {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
    return { success: false, message: "This job posting is not available." };
  }

  let values: ApplicationValues;
  try {
    values = await applicationSchema.validate(
      input,
      { abortEarly: false, stripUnknown: true },
    );
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof ValidationError
          ? error.errors[0] ?? "Choose a school and at least one position."
          : "Choose a school and at least one position.",
    };
  }

  const applicant = await getApplicantContext();
  if (!applicant) {
    return { success: false, message: "Sign in as an applicant to apply." };
  }
  if (!applicant.profile.has_submitted_pds) {
    return { success: false, message: "Submit your PDS before applying to a job." };
  }

  if (expectedPdsVersionId) {
    const latestPds = await applicant.supabase.from("pds_versions").select("id")
      .eq("applicant_id", applicant.applicant.id).eq("status", "SUBMITTED")
      .order("version_no", { ascending: false }).limit(1).maybeSingle();
    if (latestPds.error || latestPds.data?.id !== expectedPdsVersionId) {
      return { success: false, message: "Your submitted PDS has changed or could not be checked. Refresh and review your application again." };
    }
  }

  const { data: documentStatus, error: documentStatusError } =
    await applicant.supabase
      .from("v_applicant_document_status")
      .select("status")
      .eq("applicant_id", applicant.applicant.id)
      .maybeSingle();
  if (documentStatusError || !documentStatus) {
    return {
      success: false,
      message: "We could not verify your required documents. Please try again.",
    };
  }
  if (!(["APPROVED", "FOR_REVIEW"] as string[]).includes(documentStatus.status)) {
    return {
      success: false,
      message:
        "Upload and submit all required documents for review before you apply.",
    };
  }

  const { data: job, error: jobError } = await applicant.supabase
    .from("job_postings")
    .select("id, status, deadline")
    .eq("id", jobId)
    .maybeSingle();
  if (jobError || !job || job.status !== "OPEN" || (job.deadline && Date.parse(job.deadline) <= Date.now())) {
    return { success: false, message: "This posting is closed or no longer accepting applications." };
  }

  const { data: selectedPositions, error: positionsError } = await applicant.supabase
    .from("job_posting_positions")
    .select("position_id, positions(application_type(name))")
    .eq("job_id", jobId)
    .in("position_id", values.positionIds);
  if (positionsError || !selectedPositions || selectedPositions.length !== values.positionIds.length) {
    return { success: false, message: "The selected positions have changed. Refresh and try again." };
  }
  const tracks = new Set(selectedPositions.map((item) => item.positions?.application_type?.name));
  if (tracks.size !== 1 || (!tracks.has("teaching") && !tracks.has("non-teaching"))) {
    return { success: false, message: "Choose positions from one hiring track." };
  }
  const isTeaching = tracks.has("teaching");
  if (isTeaching && !values.schoolId) return { success: false, message: "Choose a school." };
  if (!isTeaching && values.schoolId) return { success: false, message: "Non-teaching applications go directly to the division office." };

  const { data: applicationIds, error } = await applicant.supabase.rpc(
    isTeaching ? "apply_to_job_positions_for_school" : "apply_to_job_positions_for_division",
    isTeaching ? { p_job_id: jobId, p_school_id: values.schoolId, p_position_ids: values.positionIds }
      : { p_job_id: jobId, p_position_ids: values.positionIds },
  );
  if (error || !applicationIds?.length) {
    const errorMessage = error?.message ?? "";
    let message =
      "Your application could not be submitted. Please try again or contact HR.";

    if (error?.code === "PGRST202") {
      message =
        "The application service has not been updated yet. Please try again later or contact HR.";
    } else if (
      errorMessage.includes("Submit required document for review:")
    ) {
      message = errorMessage.replace(/^.*Submit required document for review:/, "Upload and submit for review:").split(" (SQLSTATE")[0];
    } else if (errorMessage.includes("Position requirements are unavailable")) {
      message = "The position requirements are unavailable. Contact HR before applying.";
    } else if (
      errorMessage.includes(
        "All required documents must be submitted for review before applying",
      )
    ) {
      message =
        "Upload and submit all required documents for review before you apply.";
    } else if (
      errorMessage.includes("Choose positions included in this job posting")
    ) {
      message =
        "One or more positions are no longer available for this posting. Refresh and choose available positions.";
    } else if (
      errorMessage.includes(
        "This posting has an existing application without a recorded position",
      )
    ) {
      message =
        "This posting has an existing application that cannot be matched to a position. Contact HR for assistance.";
    } else if (errorMessage.includes("Choose each position only once")) {
      message = "Choose each position only once.";
    } else if (errorMessage.includes("The job is not open for applications")) {
      message = "This posting is closed or no longer accepting applications.";
    } else if (errorMessage.includes("Choose the school already selected")) {
      message = "Use the school already selected for your applications to this posting.";
    } else if (errorMessage.includes("Choose an active school")) {
      message = "This school is no longer available. Refresh and select an active school.";
    } else if (errorMessage.includes("Select a school")) {
      message = "Select the school you are applying to.";
    } else if (errorMessage.includes("Submit a PDS before applying")) {
      message = "Submit your PDS before applying to a job.";
    }

    return {
      success: false,
      message,
    };
  }

  revalidatePath("/applicant/jobs");
  revalidatePath(`/applicant/jobs/${jobId}`);
  revalidatePath("/applicant/applications");
  revalidatePath("/applicant/dashboard");
  revalidatePath("/applicant/documents");
  revalidatePath("/evaluator/evaluation-schedules");
  revalidatePath("/admin/assignments");
  revalidatePath("/hr/schools");
  for (const applicationId of applicationIds) {
    revalidatePath(`/applicant/applications/${applicationId}`);
    revalidatePath(`/evaluator/applications/${applicationId}`);
    revalidatePath(`/hr/applications/${applicationId}`);
  }
  return { success: true, applicationIds };
}
