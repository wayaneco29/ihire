"use server";

import { revalidatePath } from "next/cache";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";

function scheduleError(message: string) {
  if (message.includes("HR must set an evaluation start date")) return "HR must set an evaluation start date before school reviews can begin.";
  if (message.includes("evaluation start date has not been reached")) return "School reviews open on the evaluation start date. Please return then.";
  return null;
}

const isUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

export async function submitSchoolCriterionScore(input: {
  applicationId: string;
  criterionId: string;
  points: number | null;
}): Promise<{ success: boolean; message: string }> {
  if (!input || !isUuid(input.applicationId) || !isUuid(input.criterionId)
    || typeof input.points !== "number" || !Number.isFinite(input.points)) {
    return { success: false, message: "Enter a valid criterion score." };
  }
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace) return { success: false, message: "School review access is required." };
  const { error } = await workspace.supabase.rpc("save_school_criterion_score", {
    p_application_id: input.applicationId,
    p_criterion_id: input.criterionId,
    p_points: input.points,
  });
  if (error) {
    const scheduleMessage = scheduleError(error.message);
    if (scheduleMessage) return { success: false, message: scheduleMessage };
    const message = error.message.includes("criterion is not assigned")
      ? "This criterion is not assigned to your account."
      : error.message.includes("criterion maximum")
        ? "Enter a score within the criterion’s maximum."
        : error.message.includes("closed for scoring")
          ? "This application is closed for scoring."
          : "The score could not be saved. Refresh and try again.";
    return { success: false, message };
  }
  revalidatePath(`/school-work/applications/${input.applicationId}`);
  revalidatePath("/school-work");
  revalidatePath(`/applicant/applications/${input.applicationId}`);
  revalidatePath("/applicant", "layout");
  return { success: true, message: "Your score has been saved." };
}

export async function submitSchoolPhysicalDocumentFinding(input: {
  applicationId: string;
  documentId: string;
  finding: string;
  remarks: string;
}): Promise<{ success: boolean; message: string }> {
  if (!input || !isUuid(input.applicationId) || !isUuid(input.documentId)
    || !["LEGITIMATE", "NEEDS_CLOSER_LOOK", "NOT_LEGITIMATE"].includes(input.finding)
    || typeof input.remarks !== "string" || input.remarks.length > 2000) {
    return { success: false, message: "Enter a valid physical document review." };
  }
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace) return { success: false, message: "School review access is required." };
  const { error } = await workspace.supabase.rpc("record_application_document_authenticity_finding", {
    p_application_id: input.applicationId,
    p_document_id: input.documentId,
    p_finding: input.finding,
    p_remarks: input.remarks.trim() || null,
  });
  if (error) return { success: false, message: scheduleError(error.message) ?? "The physical document finding could not be saved. Refresh and try again." };
  revalidatePath(`/school-work/applications/${input.applicationId}`);
  revalidatePath(`/applicant/applications/${input.applicationId}`);
  revalidatePath("/applicant", "layout");
  return { success: true, message: "Physical document finding saved." };
}

export async function submitSchoolHeadDecision(input: {
  applicationId: string;
  result: string;
  remarks: string;
}): Promise<{ success: boolean; message: string }> {
  if (!input || !isUuid(input.applicationId)
    || !["QUALIFIED", "NOT_QUALIFIED"].includes(input.result)
    || typeof input.remarks !== "string" || input.remarks.length > 2000) {
    return { success: false, message: "Enter a valid School Head decision." };
  }
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace?.isHead) return { success: false, message: "Only the assigned School Head can record this decision." };
  const { error } = await workspace.supabase.rpc("record_school_head_decision", {
    p_application_id: input.applicationId,
    p_result: input.result,
    p_remarks: input.remarks.trim() || null,
  });
  if (error) {
    const scheduleMessage = scheduleError(error.message);
    if (scheduleMessage) return { success: false, message: scheduleMessage };
    const message = error.message.includes("All hiring slots have been filled")
      ? "All hiring slots are filled. Contact HR before recording a decision."
      : error.message.includes("central document reviews")
      ? "Complete central online verification of required documents before qualifying this applicant."
      : error.message.includes("school physical document findings")
        ? "Verify all required physical originals as legitimate before qualifying this applicant."
        : error.message.includes("minimum total score")
          ? "The total is below the minimum score for this position."
          : error.message.includes("Complete every assigned") || error.message.includes("All assigned school scoring")
            ? "Every assigned score must be complete before making a decision."
            : "The School Head decision could not be saved. Refresh and try again.";
    return { success: false, message };
  }
  revalidatePath(`/school-work/applications/${input.applicationId}`);
  revalidatePath("/school-work");
  revalidatePath(`/applicant/applications/${input.applicationId}`);
  revalidatePath("/applicant/applications");
  revalidatePath("/hr/postings");
  revalidatePath("/applicant", "layout");
  return { success: true, message: input.result === "QUALIFIED" ? "Applicant marked Qualified." : "Applicant marked Not Qualified." };
}

export async function createSchoolDocumentPreviewUrl(input: {
  applicationId: string;
  documentId: string;
}): Promise<{ success: boolean; message: string; signedUrl?: string; contentType?: string }> {
  if (!input || !isUuid(input.applicationId) || !isUuid(input.documentId)) {
    return { success: false, message: "Choose a valid document." };
  }
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace) return { success: false, message: "School review access is required." };
  const { data: document, error: documentError } = await workspace.supabase
    .from("v_anonymized_documents")
    .select("storage_key")
    .eq("application_id", input.applicationId)
    .eq("document_id", input.documentId)
    .maybeSingle();
  if (documentError || !document) return { success: false, message: "This document is no longer available for preview." };

  const storage = workspace.supabase.storage.from("applicant-documents");
  const { data: files, error: fileError } = await storage.list("", {
    limit: 1000,
    search: document.storage_key,
  });
  if (fileError) return { success: false, message: "Document details could not be loaded. Please try again." };
  const file = files.find((item) => item.name === document.storage_key);
  if (!file) return { success: false, message: "This document file is no longer available." };

  const { data, error } = await storage.createSignedUrl(document.storage_key, 60);
  if (error || !data?.signedUrl) return { success: false, message: "A secure preview link could not be created." };
  return {
    success: true,
    message: "Secure document preview ready.",
    signedUrl: data.signedUrl,
    contentType: typeof file.metadata?.mimetype === "string" ? file.metadata.mimetype : undefined,
  };
}
