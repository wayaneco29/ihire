"use server";

import { revalidatePath } from "next/cache";
import { ValidationError } from "yup";
import { getHrContext } from "@/lib/auth/server";
import type { Json } from "@/types/database-json";
import {
  positionSchema,
  positionRequirementsSchema,
  type PositionValues,
} from "./schema";

type ActionResult = { success: boolean; message: string };

export async function saveScoringProfile(positionId: string, input: unknown): Promise<ActionResult> {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "HR access is required." };
  const { data: position, error: positionError } = await hr.supabase.from("positions")
    .select("application_type(name)").eq("id", positionId).maybeSingle();
  if (positionError || !position) return { success: false, message: "Position unavailable." };
  const track = position.application_type?.name === "non-teaching" ? "non-teaching" : "teaching";
  const { scoringRulesSchema, scoringPublicationError } = await import("@/utils/scoring-schema");
  try {
    const rules = await scoringRulesSchema.validate(input, { abortEarly: false, stripUnknown: true });
    const issue = scoringPublicationError(rules, track);
    if (issue) return { success: false, message: issue };
    const { error } = await hr.supabase.rpc("save_position_scoring_profile", { p_position_id: positionId, p_rules: rules as unknown as Json });
    if (error) return { success: false, message: error.code === "22023" ? error.message : "The scoring profile could not be saved." };
    revalidatePath("/hr/criteria");
    revalidatePath("/hr/postings");
    return { success: true, message: "Scoring profile saved as a new version." };
  } catch (error) {
    return { success: false, message: error instanceof ValidationError ? error.errors[0] : "Check the scoring rules." };
  }
}

export async function createPosition(input: unknown): Promise<ActionResult> {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "HR access is required." };

  let values: PositionValues;
  try {
    values = await positionSchema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof ValidationError
          ? (error.errors[0] ?? "Check the position details.")
          : "Check the position details.",
    };
  }

  const applicationType =
    values.applicationType === "TEACHING" ? "teaching" : "non-teaching";
  const { data: applicationTypeData, error: applicationTypeError } =
    await hr.supabase
      .from("application_type")
      .select("id")
      .eq("name", applicationType)
      .single();

  if (applicationTypeError || !applicationTypeData) {
    return { success: false, message: "The position could not be created." };
  }

  const { error } = await hr.supabase.from("positions").insert({
    application_type_id: applicationTypeData.id,
    title: values.title,
  });

  if (error?.code === "23505") {
    return {
      success: false,
      message: "That title already exists for this application type.",
    };
  }
  if (error) {
    return { success: false, message: "The position could not be created." };
  }

  revalidatePath("/hr/criteria");
  revalidatePath("/hr/postings/new");
  revalidatePath("/hr/postings");
  return { success: true, message: "Position created." };
}

export async function savePositionRequirements(positionId: string, input: unknown): Promise<ActionResult> {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "HR access is required." };
  if (!/^[0-9a-f-]{36}$/i.test(positionId)) return { success: false, message: "Position unavailable." };
  try {
    const values = await positionRequirementsSchema.validate(input, { abortEarly: false, stripUnknown: true });
    const { error } = await hr.supabase.rpc("save_non_teaching_position_requirements", {
      p_position_id: positionId,
      p_qualification_notes: values.qualificationNotes,
      p_document_type_ids: values.documentTypeIds,
    });
    if (error) return { success: false, message: error.code === "22023" ? error.message : "Requirements could not be saved." };
    revalidatePath("/hr/criteria");
    revalidatePath("/hr/postings/new");
    return { success: true, message: "Position requirements saved." };
  } catch (error) {
    return { success: false, message: error instanceof ValidationError ? error.errors[0] : "Check the requirements." };
  }
}

export async function saveCriterionGuidance(positionId: string, entries: Array<{ criterionId: string; description: string }>): Promise<ActionResult> {
  const hr = await getHrContext();
  if (!hr) return { success: false, message: "HR access is required." };
  if (!/^[0-9a-f-]{36}$/i.test(positionId) || !Array.isArray(entries) || entries.length !== 8 ||
    entries.some((entry) => !/^[0-9a-f-]{36}$/i.test(entry.criterionId) || typeof entry.description !== "string" || entry.description.length > 2000)) {
    return { success: false, message: "Provide up to 2,000 characters of guidance for each criterion." };
  }
  const { error } = await hr.supabase.rpc("save_non_teaching_criterion_guidance", {
    p_position_id: positionId,
    p_descriptions: entries.map((entry) => ({ criterion_id: entry.criterionId, description: entry.description })) as unknown as Json,
  });
  if (error) return { success: false, message: error.code === "22023" ? error.message : "Criterion guidance could not be saved." };
  revalidatePath("/hr/criteria");
  return { success: true, message: "Criterion guidance saved for future profiles." };
}
