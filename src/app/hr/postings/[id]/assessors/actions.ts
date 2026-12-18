"use server";

import { revalidatePath } from "next/cache";
import { getHrContext } from "@/lib/auth/server";

const isUuid = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

export async function setDivisionApplicationAssessor(jobId: string, applicationId: string, assessorId: string | null) {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "HR access is required." };
  if (!isUuid(jobId) || !isUuid(applicationId) || (assessorId !== null && !isUuid(assessorId))) {
    return { success: false, message: "Choose a valid application and assessor." };
  }
  const { data: roster, error: rosterError } = await hr.supabase.rpc("get_division_assessor_roster", { p_job_id: jobId });
  if (rosterError || !roster?.some((item) => item.application_id === applicationId)) {
    return { success: false, message: "Application is no longer available in this posting." };
  }
  const { error } = assessorId === null
    ? await hr.supabase.rpc("clear_division_application_assessor", { p_application_id: applicationId })
    : await hr.supabase.rpc("assign_division_application_assessor", { p_application_id: applicationId, p_assessor_profile_id: assessorId });
  if (error) return { success: false, message: error.code === "22023" ? error.message : "Assignment could not be saved." };
  revalidatePath(`/hr/postings/${jobId}/assessors`);
  return { success: true, message: assessorId ? "Assessor assigned." : "Assessor removed." };
}

export async function setDivisionAssessmentLead(jobId: string, leadId: string | null) {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "HR access is required." };
  if (!isUuid(jobId) || (leadId !== null && !isUuid(leadId))) return { success: false, message: "Choose a valid assessment lead." };
  const { error } = await hr.supabase.rpc("set_division_assessment_lead", {
    p_job_id: jobId, p_lead_profile_id: leadId,
  });
  if (error) return { success: false, message: error.code === "22023" ? error.message : "Assessment lead could not be saved." };
  revalidatePath(`/hr/postings/${jobId}/assessors`);
  revalidatePath("/division-office");
  return { success: true, message: leadId ? "Assessment lead designated." : "Assessment lead removed." };
}
