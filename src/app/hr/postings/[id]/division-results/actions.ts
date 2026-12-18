"use server";

import { revalidatePath } from "next/cache";
import { getHrContext } from "@/lib/auth/server";

const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

export async function saveDivisionAdministration(input: {
  applicationId: string; jobId: string; backgroundInvestigation: string;
  appointmentNotes: string; probationNotes: string; district: string;
}) {
  if (!input || !isUuid(input.applicationId) || !isUuid(input.jobId)
    || typeof input.backgroundInvestigation !== "string" || input.backgroundInvestigation.length > 1000
    || typeof input.appointmentNotes !== "string" || input.appointmentNotes.length > 1000
    || typeof input.probationNotes !== "string" || input.probationNotes.length > 1000
    || typeof input.district !== "string" || input.district.length > 200) {
    return { success: false, message: "Enter valid administrative details." };
  }
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "HR access is required." };
  const { error } = await hr.supabase.rpc("save_division_application_administration", {
    p_application_id: input.applicationId,
    p_background_investigation: input.backgroundInvestigation.trim(),
    p_appointment_notes: input.appointmentNotes.trim(),
    p_probation_notes: input.probationNotes.trim(),
    p_district: input.district.trim(),
  });
  if (error) return { success: false, message: "Administrative details could not be saved." };
  revalidatePath(`/hr/postings/${input.jobId}/division-results`);
  return { success: true, message: "Administrative details saved separately from scoring." };
}
