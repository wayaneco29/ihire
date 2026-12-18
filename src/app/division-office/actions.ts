"use server";

import { revalidatePath } from "next/cache";
import { getDivisionAssessorContext } from "@/lib/auth/server";

const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

export async function saveDivisionScore(input: { applicationId: string; criterionId: string; points: number; remarks: string }) {
  if (!input || !isUuid(input.applicationId) || !isUuid(input.criterionId)
    || typeof input.points !== "number" || !Number.isFinite(input.points)
    || typeof input.remarks !== "string" || input.remarks.length > 2000) {
    return { success: false, message: "Enter valid points and remarks." };
  }
  const context = await getDivisionAssessorContext();
  if (!context) return { success: false, message: "Division Office assessor access is required." };
  const { error } = await context.supabase.rpc("save_division_criterion_score", {
    p_application_id: input.applicationId, p_criterion_id: input.criterionId,
    p_points: input.points, p_remarks: input.remarks.trim(),
  });
  if (error) return { success: false, message: error.message.includes("criterion maximum") ? "Score exceeds the criterion maximum." : error.message.includes("not assigned") ? "This application is no longer assigned to you." : error.message.includes("closed for scoring") ? "This application is closed for scoring." : "The score could not be saved. Refresh and try again." };
  revalidatePath(`/division-office/applications/${input.applicationId}`);
  revalidatePath("/division-office");
  revalidatePath(`/applicant/applications/${input.applicationId}`);
  revalidatePath("/applicant/dashboard");
  return { success: true, message: "Criterion score saved." };
}

export async function finalizeDivisionResult(input: { applicationId: string; result: "QUALIFIED" | "NOT_QUALIFIED"; remarks: string }) {
  if (!input || !isUuid(input.applicationId) || !["QUALIFIED", "NOT_QUALIFIED"].includes(input.result)
    || typeof input.remarks !== "string" || input.remarks.length > 2000) {
    return { success: false, message: "Choose a valid result and enter remarks." };
  }
  const context = await getDivisionAssessorContext();
  if (!context) return { success: false, message: "Division Office lead access is required." };
  const { error } = await context.supabase.rpc("finalize_division_assessment", {
    p_application_id: input.applicationId, p_result: input.result, p_remarks: input.remarks.trim(),
  });
  if (error) {
    const message = error.message.includes("documents must be verified") ? "All attached required documents must be verified before qualification."
      : error.message.includes("below the position minimum") ? "The score is below the position minimum."
        : error.message.includes("scorer cannot finalize") ? "A different designated lead must finalize this scorer's assessment."
          : error.message.includes("Complete") ? "Complete all criterion scores before finalizing."
            : error.message.includes("designated") ? "You are no longer the designated assessment lead."
              : "The result could not be finalized. Refresh and try again.";
    return { success: false, message };
  }
  revalidatePath(`/division-office/applications/${input.applicationId}`);
  revalidatePath("/division-office");
  revalidatePath(`/applicant/applications/${input.applicationId}`);
  revalidatePath("/applicant/applications");
  revalidatePath("/applicant/dashboard");
  revalidatePath("/hr/postings");
  return { success: true, message: "Assessment result finalized." };
}

export async function createDivisionEvidencePreview(input: { applicationId: string; documentId: string }) {
  if (!input || !isUuid(input.applicationId) || !isUuid(input.documentId)) return { success: false, message: "Choose a valid document.", url: null };
  const context = await getDivisionAssessorContext();
  if (!context) return { success: false, message: "Division Office access is required.", url: null };
  const access = await context.supabase.rpc("get_division_assessment_case", { p_application_id: input.applicationId });
  if (access.error || !access.data) return { success: false, message: "This case is no longer available.", url: null };
  const evidence = await context.supabase.from("application_document_evidence")
    .select("document_id").eq("application_id", input.applicationId).eq("document_id", input.documentId).maybeSingle();
  if (evidence.error || !evidence.data) return { success: false, message: "This document is not attached to this application.", url: null };
  const document = await context.supabase.from("documents").select("file_path").eq("id", input.documentId).maybeSingle();
  if (document.error || !document.data) return { success: false, message: "The document is unavailable.", url: null };
  const signed = await context.supabase.storage.from("applicant-documents").createSignedUrl(document.data.file_path, 60);
  return signed.error || !signed.data?.signedUrl
    ? { success: false, message: "A secure preview could not be created.", url: null }
    : { success: true, message: "Preview ready.", url: signed.data.signedUrl };
}
