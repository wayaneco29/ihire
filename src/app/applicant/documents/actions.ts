"use server";

import { revalidatePath } from "next/cache";
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  canReplaceVerifiedDocumentType,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  MAX_DOCUMENT_FILE_SIZE_LABEL,
  TRAINING_CERTIFICATE_DOCUMENT_TYPE,
  TRANSCRIPT_DOCUMENT_TYPE,
} from "@/constants/documents";
import {
  PDS_EDUCATION_NOT_LINKED_VALUE,
  TOR_EDUCATION_LEVEL_OPTIONS,
} from "@/constants/pds-options";
import { getApplicantContext } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
} from "@/types/database";
import type {
  GraduateDegreeType,
  TorEducationDetails,
  TorEducationLevel,
} from "@/types/tor-education-details";

const ALLOWED_TYPES = new Set<string>(ALLOWED_DOCUMENT_MIME_TYPES);
const TRANSCRIPT_MANUAL_INPUT_KEYS = [
  "total_units",
  "is_graduated",
  "school_name",
  "degree_course",
  "period_from",
  "period_to",
  "highest_level_units_earned",
  "college_degree_completed",
  "honors_received",
  "graduate_degree_type",
] as const;

type PdsEducationRow = Tables<"pds_education">;
type PdsEducationDraftRow = Pick<
  PdsEducationRow,
  | "degree_course"
  | "college_degree_completed"
  | "graduate_degree_completed"
  | "graduate_degree_type"
  | "graduate_units_earned"
  | "highest_level_units_earned"
  | "honors_received"
  | "level"
  | "id"
  | "period_from"
  | "period_to"
  | "school_name"
  | "year_graduated"
>;

function asJsonRecord(value: Json | undefined): Record<string, Json> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, Json>)
    : {};
}

function toTorEducationDetails(
  row: PdsEducationRow,
  level: TorEducationLevel,
): TorEducationDetails {
  const graduateDegreeType: GraduateDegreeType | null =
    row.graduate_degree_type === "MASTERS" ||
    row.graduate_degree_type === "DOCTORATE"
      ? row.graduate_degree_type
      : null;

  return {
    level,
    school_name: row.school_name,
    degree_course: row.degree_course,
    period_from: row.period_from,
    period_to: row.period_to,
    highest_level_units_earned:
      level === "COLLEGE" ? row.highest_level_units_earned : null,
    college_degree_completed:
      level === "COLLEGE" ? row.college_degree_completed : null,
    honors_received: row.honors_received,
    graduate_degree_type:
      level === "GRADUATE_STUDIES" ? graduateDegreeType : null,
    graduate_degree_completed:
      level === "GRADUATE_STUDIES" ? row.graduate_degree_completed : null,
    graduate_units_earned:
      level === "GRADUATE_STUDIES" ? row.graduate_units_earned : null,
  };
}

function toPdsEducationDraftRow(
  row: PdsEducationDraftRow,
): Record<string, Json> {
  return {
    pds_education_id: row.id,
    level: row.level,
    college_degree_completed: row.college_degree_completed,
    graduate_degree_type: row.graduate_degree_type,
    graduate_degree_completed: row.graduate_degree_completed,
    graduate_units_earned: row.graduate_units_earned,
    school_name: row.school_name ?? "",
    degree_course: row.degree_course ?? "",
    period_from: row.period_from,
    period_to: row.period_to,
    highest_level_units_earned: row.highest_level_units_earned ?? "",
    year_graduated: row.year_graduated,
    honors_received: row.honors_received ?? "",
  };
}

function mergePdsEducationDraftData(
  draftData: Json,
  educationRow: Record<string, Json>,
  append = false,
): Json {
  const draft = asJsonRecord(draftData);
  const stepThree = asJsonRecord(draft["3"]);
  const savedEducation = Array.isArray(stepThree.education)
    ? stepThree.education
    : [];
  let replaced = false;
  const education = savedEducation.map((value) => {
    const row = asJsonRecord(value);
    if (!append && !replaced && row.level === educationRow.level) {
      replaced = true;
      return { ...row, ...educationRow };
    }
    return value;
  });

  if (append || !replaced) education.push(educationRow);

  return {
    ...draft,
    "3": { ...stepThree, education },
  };
}

export type DocumentUploadResult =
  | {
      success: true;
      version: number;
      pdsSynced: boolean;
      pdsEducationSynced: boolean;
      submittedForReview: boolean;
    }
  | { success: false; message: string };

export type SubmitDocumentsResult =
  | { success: true; submittedCount: number; message: string }
  | { success: false; message: string };

export async function submitApplicantDocumentsForReview(): Promise<SubmitDocumentsResult> {
  const applicant = await getApplicantContext();
  if (!applicant) {
    return {
      success: false,
      message: "Sign in as an applicant to submit documents.",
    };
  }

  const { data: submittedCount, error } = await applicant.supabase.rpc(
    "submit_applicant_documents_for_review",
  );
  if (error || submittedCount === null) {
    return {
      success: false,
      message:
        "Your documents could not be submitted for review. Please try again.",
    };
  }

  revalidatePath("/applicant/documents");
  revalidatePath("/applicant/jobs");
  revalidatePath("/applicant/dashboard");
  return {
    success: true,
    submittedCount,
    message:
      submittedCount > 0
        ? `${submittedCount} document${submittedCount === 1 ? "" : "s"} submitted for review.`
        : "There are no new documents waiting to be submitted.",
  };
}

function parseMetric(
  raw: FormDataEntryValue | null,
  max: number,
  label: string,
  required: boolean,
): { value: number | null; error: string | null } {
  const parsed =
    typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    return required
      ? { value: null, error: `Enter ${label}.` }
      : { value: null, error: null };
  }
  if (
    parsed < 0 ||
    parsed > max ||
    Math.abs(parsed * 100 - Math.round(parsed * 100)) >= 1e-8
  ) {
    return {
      value: null,
      error: `Enter ${label} from 0 to ${max.toLocaleString()}, using at most two decimals.`,
    };
  }
  return { value: parsed, error: null };
}

function parseCertificateDate(raw: FormDataEntryValue | null): {
  value: string | null;
  error: string | null;
} {
  if (raw === null || (typeof raw === "string" && !raw.trim())) {
    return { value: null, error: null };
  }
  if (typeof raw !== "string") {
    return { value: null, error: "Enter a valid certificate date." };
  }

  const value = raw.trim();
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, yearText, monthText, dayText] = isoMatch;
    const year = Number(yearText);
    const month = Number(monthText) - 1;
    const day = Number(dayText);
    const date = new Date(Date.UTC(year, month, day));
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month &&
      date.getUTCDate() === day
    ) {
      return { value, error: null };
    }
  }

  const textMatch = value.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  const months = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  if (textMatch) {
    const month = months.findIndex((name) =>
      name.startsWith(textMatch[1].toLowerCase()),
    );
    const day = Number(textMatch[2]);
    const year = Number(textMatch[3]);
    if (month >= 0) {
      const date = new Date(Date.UTC(year, month, day));
      if (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month &&
        date.getUTCDate() === day
      ) {
        return {
          value: `${year.toString().padStart(4, "0")}-${(month + 1)
            .toString()
            .padStart(2, "0")}-${day.toString().padStart(2, "0")}`,
          error: null,
        };
      }
    }
  }

  return { value: null, error: "Enter a valid certificate date." };
}

function parseCertificateText(
  raw: FormDataEntryValue | null,
  label: string,
  maxLength: number,
): { value: string | null; error: string | null } {
  if (raw === null || (typeof raw === "string" && !raw.trim())) {
    return { value: null, error: null };
  }
  if (typeof raw !== "string" || raw.trim().length > maxLength) {
    return {
      value: null,
      error: `Certificate ${label} must be ${maxLength} characters or fewer.`,
    };
  }
  return { value: raw.trim(), error: null };
}

function parseEducationText(
  raw: FormDataEntryValue | null,
  label: string,
  maxLength = 500,
  requiredMessage: string | null = null,
): { value: string | null; error: string | null } {
  if (raw === null || (typeof raw === "string" && !raw.trim())) {
    return {
      value: null,
      error: requiredMessage,
    };
  }
  if (typeof raw !== "string" || raw.trim().length > maxLength) {
    return {
      value: null,
      error: `${label} must be ${maxLength} characters or fewer.`,
    };
  }
  return { value: raw.trim(), error: null };
}

function parseEducationYear(
  raw: FormDataEntryValue | null,
  label: string,
  maxYear: number,
  required = false,
): { value: number | null; error: string | null } {
  if (raw === null || (typeof raw === "string" && !raw.trim())) {
    return {
      value: null,
      error: required ? `Enter the ${label} year.` : null,
    };
  }
  const parsed = typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 1900 || parsed > maxYear) {
    return { value: null, error: `Enter a valid ${label} year.` };
  }
  return { value: parsed, error: null };
}

export async function uploadApplicantDocument(
  formData: FormData,
): Promise<DocumentUploadResult> {
  const applicant = await getApplicantContext();
  if (!applicant) {
    return {
      success: false,
      message: "Sign in as an applicant to upload documents.",
    };
  }
  const applicantSupabase = applicant.supabase;

  const documentTypeId = formData.get("document_type_id");
  const file = formData.get("file");
  if (
    typeof documentTypeId !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(documentTypeId)
  ) {
    return { success: false, message: "Choose a valid document type." };
  }
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, message: "Choose a file to upload." };
  }
  if (file.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    return {
      success: false,
      message: `Files must be ${MAX_DOCUMENT_FILE_SIZE_LABEL} or smaller.`,
    };
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return {
      success: false,
      message: "Use a PDF, JPG, PNG, DOC, or DOCX file.",
    };
  }

  const [
    { data: documentType, error: typeError },
    { data: latest, error: versionError },
  ] = await Promise.all([
    applicant.supabase
      .from("document_types")
      .select("id, name")
      .eq("id", documentTypeId)
      .maybeSingle(),
    applicant.supabase
      .from("documents")
      .select("version, status")
      .eq("applicant_id", applicant.applicant.id)
      .eq("document_type_id", documentTypeId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (typeError) {
    return {
      success: false,
      message: "We could not verify the document type. Refresh and try again.",
    };
  }
  if (!documentType) {
    return {
      success: false,
      message: "That document type is no longer available.",
    };
  }
  if (versionError) {
    return {
      success: false,
      message:
        "We could not load the current document version. Refresh and try again.",
    };
  }
  const isTrainingCertificate =
    documentType.name === TRAINING_CERTIFICATE_DOCUMENT_TYPE;
  const isTranscript = documentType.name === TRANSCRIPT_DOCUMENT_TYPE;
  if (
    latest?.status === "VERIFIED" &&
    !isTrainingCertificate &&
    !canReplaceVerifiedDocumentType(documentType.name)
  ) {
    return {
      success: false,
      message:
        "This document is verified and locked. Contact the Document Reviewer if it needs to be reopened.",
    };
  }

  const rawReplacementId = formData.get("replaces_document_id");
  let replacementDocumentId: string | null = null;
  if (rawReplacementId !== null) {
    if (
      !isTrainingCertificate ||
      typeof rawReplacementId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(rawReplacementId)
    ) {
      return {
        success: false,
        message: "Choose a valid certificate to update.",
      };
    }
    replacementDocumentId = rawReplacementId;
    const { data: existingDocument, error: existingDocumentError } =
      await applicant.supabase
        .from("documents")
        .select("id, document_type_id, status")
        .eq("id", replacementDocumentId)
        .eq("applicant_id", applicant.applicant.id)
        .maybeSingle();
    if (existingDocumentError) {
      return {
        success: false,
        message: "We could not verify this certificate. Refresh and try again.",
      };
    }
    if (
      !existingDocument ||
      existingDocument.document_type_id !== documentTypeId
    ) {
      return {
        success: false,
        message: "That certificate is no longer available to update.",
      };
    }
    if (existingDocument.status === "VERIFIED") {
      return {
        success: false,
        message: "This document is verified and locked. It cannot be replaced.",
      };
    }
    const { data: existingReplacement, error: replacementError } =
      await applicant.supabase
        .from("documents")
        .select("id")
        .eq("replaces_document_id", replacementDocumentId)
        .limit(1)
        .maybeSingle();
    if (replacementError) {
      return {
        success: false,
        message:
          "We could not verify the current certificate version. Refresh and try again.",
      };
    }
    if (existingReplacement) {
      return {
        success: false,
        message:
          "This certificate already has a newer file. Refresh and update the latest version instead.",
      };
    }
  }
  const hasOcrInput = [
    "ocr_confidence",
    "ocr_training_hours",
    "ocr_total_units",
  ].some((key) => formData.has(key));
  const hasApplicantMetricInput = [
    "certificate_title",
    "certificate_type",
    "certificate_issuer",
    "certificate_date",
    "training_hours",
    "pds_learning_development_id",
    "total_units",
    "is_graduated",
    "pds_education_id",
    "current_highest_education_level",
    "school_name",
    "degree_course",
    "period_from",
    "period_to",
    "highest_level_units_earned",
    "college_degree_completed",
    "honors_received",
    "graduate_degree_type",
  ].some((key) => formData.has(key));
  const isManualTranscriptEntry =
    isTranscript &&
    formData.get("pds_education_id") === PDS_EDUCATION_NOT_LINKED_VALUE;
  const hasManualTranscriptInput = TRANSCRIPT_MANUAL_INPUT_KEYS.some((key) =>
    formData.has(key),
  );
  if (
    (isTrainingCertificate &&
      (formData.has("total_units") ||
        formData.has("is_graduated") ||
        formData.has("pds_education_id") ||
        formData.has("current_highest_education_level") ||
        formData.has("school_name") ||
        formData.has("degree_course") ||
        formData.has("period_from") ||
        formData.has("period_to") ||
        formData.has("highest_level_units_earned") ||
        formData.has("college_degree_completed") ||
        formData.has("honors_received") ||
        formData.has("graduate_degree_type") ||
        formData.has("ocr_total_units"))) ||
    (isTranscript &&
      (formData.has("certificate_title") ||
        formData.has("certificate_type") ||
        formData.has("certificate_issuer") ||
        formData.has("certificate_date") ||
        formData.has("training_hours") ||
        formData.has("pds_learning_development_id") ||
        (!isManualTranscriptEntry && hasManualTranscriptInput) ||
        formData.has("ocr_training_hours"))) ||
    (!isTrainingCertificate &&
      !isTranscript &&
      (hasApplicantMetricInput || hasOcrInput))
  ) {
    return {
      success: false,
      message: "Document values do not match this document type.",
    };
  }

  const trainingResult = isTrainingCertificate
    ? parseMetric(
        formData.get("training_hours"),
        999999.99,
        "certificate hours",
        true,
      )
    : { value: null, error: null };
  const rawCertificateTitle = isTrainingCertificate
    ? formData.get("certificate_title")
    : null;
  const certificateTitle =
    typeof rawCertificateTitle === "string" ? rawCertificateTitle.trim() : "";
  const certificateTypeResult = isTrainingCertificate
    ? parseCertificateText(formData.get("certificate_type"), "type", 200)
    : { value: null, error: null };
  const certificateIssuerResult = isTrainingCertificate
    ? parseCertificateText(formData.get("certificate_issuer"), "issuer", 500)
    : { value: null, error: null };
  const certificateDateResult = isTrainingCertificate
    ? parseCertificateDate(formData.get("certificate_date"))
    : { value: null, error: null };
  if (
    isTrainingCertificate &&
    (!certificateTitle || certificateTitle.length > 200)
  ) {
    return {
      success: false,
      message: "Enter a certificate title of 200 characters or fewer.",
    };
  }
  const rawHighestEducationLevel = isTranscript
    ? formData.get("current_highest_education_level")
    : null;
  const currentHighestEducationLevel =
    typeof rawHighestEducationLevel === "string"
      ? (TOR_EDUCATION_LEVEL_OPTIONS.find(
          ({ value }) => value === rawHighestEducationLevel,
        )?.value ?? null)
      : null;
  const rawPdsEntryId = isTrainingCertificate
    ? (formData.get("pds_learning_development_id") ?? "")
    : isTranscript
      ? (formData.get("pds_education_id") ?? "")
      : null;
  if (
    (isTrainingCertificate || isTranscript) &&
    typeof rawPdsEntryId !== "string"
  ) {
    return {
      success: false,
      message: "Choose a valid PDS entry.",
    };
  }
  const pdsEntryId = typeof rawPdsEntryId === "string" ? rawPdsEntryId : null;
  const isManualEducationEntry = isManualTranscriptEntry;
  const isManualCollegeEntry =
    isManualEducationEntry && currentHighestEducationLevel === "COLLEGE";
  const rawCollegeDegreeCompleted = isManualCollegeEntry
    ? formData.get("college_degree_completed")
    : null;
  const collegeDegreeCompleted =
    isManualCollegeEntry &&
    (rawCollegeDegreeCompleted === "true" ||
      rawCollegeDegreeCompleted === "false")
      ? rawCollegeDegreeCompleted === "true"
      : null;
  if (
    (formData.has("college_degree_completed") && !isManualCollegeEntry) ||
    (isManualCollegeEntry && collegeDegreeCompleted === null)
  ) {
    return {
      success: false,
      message: "Indicate whether you completed the College degree.",
    };
  }
  if (isTranscript && pdsEntryId === "") {
    return {
      success: false,
      message: "Choose to link to existing or add new.",
    };
  }
  if (
    isTranscript &&
    !isManualEducationEntry &&
    pdsEntryId !== null &&
    !/^[0-9a-f-]{36}$/i.test(pdsEntryId)
  ) {
    return {
      success: false,
      message: "Choose a valid PDS education entry or select Not linked.",
    };
  }
  if (
    isTrainingCertificate &&
    pdsEntryId !== null &&
    pdsEntryId !== "" &&
    !/^[0-9a-f-]{36}$/i.test(pdsEntryId)
  ) {
    return {
      success: false,
      message: "Choose a valid PDS training entry or leave it unlinked.",
    };
  }
  const isManualGraduateStudies =
    isManualEducationEntry &&
    currentHighestEducationLevel === "GRADUATE_STUDIES";
  const isGraduateStudies = currentHighestEducationLevel === "GRADUATE_STUDIES";
  const rawIsGraduated = isManualGraduateStudies
    ? formData.get("is_graduated")
    : null;
  const isGraduated = isManualGraduateStudies
    ? rawIsGraduated === "true"
      ? true
      : rawIsGraduated === "false"
        ? false
        : null
    : null;
  if (
    isManualGraduateStudies &&
    rawIsGraduated !== "true" &&
    rawIsGraduated !== "false"
  ) {
    return {
      success: false,
      message: "Indicate whether you completed the graduate degree.",
    };
  }
  const unitsResult = isManualEducationEntry
    ? parseMetric(
        formData.get("total_units"),
        99999999.99,
        "total graduate units earned",
        isManualGraduateStudies && !isGraduated,
      )
    : { value: null, error: null };
  const schoolNameResult = isManualEducationEntry
    ? parseEducationText(
        formData.get("school_name"),
        "School name",
        500,
        "Enter the school name.",
      )
    : { value: null, error: null };
  const degreeCourseResult = isManualEducationEntry
    ? parseEducationText(
        formData.get("degree_course"),
        "Degree or course",
        500,
        "Enter the degree or course.",
      )
    : { value: null, error: null };
  const periodFromResult = isManualEducationEntry
    ? parseEducationYear(
        formData.get("period_from"),
        "start",
        new Date().getFullYear(),
        true,
      )
    : { value: null, error: null };
  const periodToResult = isManualEducationEntry
    ? parseEducationYear(
        formData.get("period_to"),
        "end",
        new Date().getFullYear() + 6,
        true,
      )
    : { value: null, error: null };
  const highestLevelUnitsResult = isManualEducationEntry
    ? parseEducationText(
        formData.get("highest_level_units_earned"),
        "Highest level or units earned",
      500,
      isManualCollegeEntry && !collegeDegreeCompleted
        ? "Enter your highest level or units earned."
        : null,
    )
    : { value: null, error: null };
  const honorsReceivedResult = isManualEducationEntry
    ? parseEducationText(
        formData.get("honors_received"),
        "Scholarship or honors received",
      )
    : { value: null, error: null };
  const rawGraduateDegreeType = isManualGraduateStudies
    ? formData.get("graduate_degree_type")
    : null;
  const graduateDegreeType =
    isManualGraduateStudies &&
    (rawGraduateDegreeType === "MASTERS" ||
      rawGraduateDegreeType === "DOCTORATE")
      ? rawGraduateDegreeType
      : null;
  const educationYearError =
    isManualEducationEntry &&
    periodToResult.value != null &&
    periodFromResult.value != null &&
    periodToResult.value < periodFromResult.value
      ? "End year must be the same as or later than the start year."
      : null;
  const graduateUnitsMustBeWholeNumber =
    isManualGraduateStudies &&
    !isGraduated &&
    unitsResult.value != null &&
    !Number.isInteger(unitsResult.value);
  if (
    trainingResult.error ||
    unitsResult.error ||
    certificateTypeResult.error ||
    certificateIssuerResult.error ||
    certificateDateResult.error ||
    schoolNameResult.error ||
    degreeCourseResult.error ||
    periodFromResult.error ||
    periodToResult.error ||
    highestLevelUnitsResult.error ||
    honorsReceivedResult.error ||
    educationYearError ||
    (isManualGraduateStudies && !graduateDegreeType) ||
    graduateUnitsMustBeWholeNumber
  ) {
    return {
      success: false,
      message:
        trainingResult.error ??
        unitsResult.error ??
        certificateTypeResult.error ??
        certificateIssuerResult.error ??
        certificateDateResult.error ??
        schoolNameResult.error ??
        degreeCourseResult.error ??
        periodFromResult.error ??
        periodToResult.error ??
        highestLevelUnitsResult.error ??
        honorsReceivedResult.error ??
        educationYearError ??
        (isManualGraduateStudies && !graduateDegreeType
          ? "Choose a graduate degree type."
          : null) ??
        (graduateUnitsMustBeWholeNumber
          ? "Graduate units must be a whole number."
          : null) ??
        "Enter a valid document value.",
    };
  }
  if (isTranscript && !currentHighestEducationLevel) {
    return {
      success: false,
      message: "Choose whether this TOR is for College or Graduate Studies.",
    };
  }
  let educationDetails: TorEducationDetails | null =
    isManualEducationEntry && currentHighestEducationLevel
      ? {
          level: currentHighestEducationLevel,
          school_name: schoolNameResult.value,
          degree_course: degreeCourseResult.value,
          period_from: periodFromResult.value,
          period_to: periodToResult.value,
          highest_level_units_earned:
            currentHighestEducationLevel === "COLLEGE"
              ? highestLevelUnitsResult.value
              : null,
          college_degree_completed:
            currentHighestEducationLevel === "COLLEGE"
              ? collegeDegreeCompleted
              : null,
          honors_received: honorsReceivedResult.value,
          graduate_degree_type: isGraduateStudies ? graduateDegreeType : null,
          graduate_degree_completed: isGraduateStudies ? isGraduated : null,
          graduate_units_earned:
            isGraduateStudies && !isGraduated ? unitsResult.value : null,
        }
      : null;

  let ocrTrainingHours: number | null = null;
  let ocrTotalUnits: number | null = null;
  let ocrConfidence: number | null = null;
  if (hasOcrInput) {
    const rawConfidence = formData.get("ocr_confidence");
    const confidenceResult = parseMetric(
      rawConfidence,
      100,
      "OCR confidence",
      true,
    );
    if (confidenceResult.error) {
      return { success: false, message: confidenceResult.error };
    }
    ocrConfidence = confidenceResult.value;
    if (isTrainingCertificate) {
      const result = parseMetric(
        formData.get("ocr_training_hours"),
        999999.99,
        "OCR training hours",
        false,
      );
      if (result.error) return { success: false, message: result.error };
      ocrTrainingHours = result.value;
    }
    if (isTranscript) {
      const result = parseMetric(
        formData.get("ocr_total_units"),
        99999999.99,
        "OCR transcript units",
        false,
      );
      if (result.error) return { success: false, message: result.error };
      ocrTotalUnits = result.value;
    }
  }

  let pdsLearningDevelopmentId: string | null = null;
  let pdsLearningDevelopmentSortOrder: number | null = null;
  let pdsLearningDevelopmentNeedsClone = false;
  let pdsDraftVersionId: string | null = null;
  let pdsEducationId: string | null = null;
  let pdsEducationNeedsSync = false;
  let activePds: Pick<
    Tables<"pds_versions">,
    "id" | "status" | "version_no"
  > | null = null;
  if (isTrainingCertificate || isTranscript) {
    if (isTranscript || pdsEntryId) {
      const { data: pdsVersions, error: pdsError } = await applicant.supabase
        .from("pds_versions")
        .select("id, status, version_no")
        .eq("applicant_id", applicant.applicant.id)
        .in("status", ["DRAFT", "SUBMITTED"])
        .order("version_no", { ascending: false });
      if (pdsError) {
        return {
          success: false,
          message: "We could not verify your PDS. Refresh and try again.",
        };
      }
      const selectedPds =
        pdsVersions?.find((pds) => pds.status === "DRAFT") ??
        pdsVersions?.find((pds) => pds.status === "SUBMITTED");
      activePds = selectedPds ?? null;
      if (!selectedPds && !isManualEducationEntry) {
        return {
          success: false,
          message: "Complete a PDS before linking this document to an entry.",
        };
      }

      if (isTrainingCertificate && pdsEntryId) {
        const { data: entry, error: entryError } = await applicant.supabase
          .from("pds_learning_development")
          .select("id, sort_order")
          .eq("id", pdsEntryId)
          .eq("pds_version_id", activePds!.id)
          .maybeSingle();
        if (entryError) {
          return {
            success: false,
            message:
              "We could not verify that PDS training entry. Refresh and try again.",
          };
        }
        if (!entry) {
          return {
            success: false,
            message:
              "That PDS training entry is no longer available. Refresh and choose again.",
          };
        }
        pdsLearningDevelopmentId = entry.id;
        pdsLearningDevelopmentSortOrder = entry.sort_order;
        if (activePds!.status === "DRAFT") {
          pdsDraftVersionId = activePds!.id;
        } else {
          pdsLearningDevelopmentNeedsClone = true;
        }
      } else if (isTranscript && isManualEducationEntry) {
        pdsEducationNeedsSync = true;
      } else if (isTranscript && pdsEntryId && activePds) {
        const { data: entry, error: entryError } = await applicant.supabase
          .from("pds_education")
          .select("*")
          .eq("id", pdsEntryId)
          .eq("pds_version_id", activePds.id)
          .maybeSingle();
        if (entryError) {
          return {
            success: false,
            message:
              "We could not verify that PDS education entry. Refresh and try again.",
          };
        }
        if (!entry || entry.level !== currentHighestEducationLevel) {
          return {
            success: false,
            message:
              "Choose a PDS education entry that matches this TOR's level.",
          };
        }
        pdsEducationId = entry.id;
        educationDetails = toTorEducationDetails(
          entry,
          currentHighestEducationLevel!,
        );
      }
    }
  }

  const version = (latest?.version ?? 0) + 1;
  const filePath = crypto.randomUUID();
  const admin = createAdminClient();
  const { error: uploadError } = await admin.storage
    .from("applicant-documents")
    .upload(filePath, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    return {
      success: false,
      message: "The file could not be uploaded. Please try again.",
    };
  }

  let pdsSynced = false;
  let pdsEducationSynced = false;
  let pdsSyncSnapshot: {
    id: string;
    pds_version_id: string;
    title: string;
    date_from: string | null;
    date_to: string | null;
    hours: number | null;
    conducted_by: string | null;
  } | null = null;
  if (
    isTrainingCertificate &&
    pdsLearningDevelopmentId &&
    pdsLearningDevelopmentSortOrder !== null
  ) {
    if (pdsLearningDevelopmentNeedsClone) {
      const { data: clonedDraftId, error: cloneError } =
        await applicant.supabase.rpc("clone_pds_version");
      if (cloneError || !clonedDraftId) {
        await admin.storage.from("applicant-documents").remove([filePath]);
        return {
          success: false,
          message:
            "A PDS draft could not be prepared for syncing. Refresh and try again.",
        };
      }
      pdsDraftVersionId = clonedDraftId;
      const { data: draftEntry, error: draftEntryError } =
        await applicant.supabase
          .from("pds_learning_development")
          .select("id")
          .eq("pds_version_id", clonedDraftId)
          .eq("sort_order", pdsLearningDevelopmentSortOrder)
          .maybeSingle();
      if (draftEntryError || !draftEntry) {
        await admin.storage.from("applicant-documents").remove([filePath]);
        return {
          success: false,
          message:
            "The linked training entry could not be found in your PDS draft. Refresh and try again.",
        };
      }
      pdsLearningDevelopmentId = draftEntry.id;
    }

    if (!pdsDraftVersionId) {
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message: "The linked training entry is not in an editable PDS draft.",
      };
    }

    const { data: existingDraftEntry, error: existingDraftEntryError } =
      await applicant.supabase
        .from("pds_learning_development")
        .select(
          "id, pds_version_id, title, date_from, date_to, hours, conducted_by",
        )
        .eq("id", pdsLearningDevelopmentId)
        .eq("pds_version_id", pdsDraftVersionId)
        .maybeSingle();
    if (existingDraftEntryError || !existingDraftEntry) {
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message:
          "The linked training entry could not be updated in your PDS draft.",
      };
    }
    pdsSyncSnapshot = existingDraftEntry;
    const pdsUpdate = await applicant.supabase
      .from("pds_learning_development")
      .update({
        title: certificateTitle,
        hours: trainingResult.value,
        ...(certificateIssuerResult.value
          ? { conducted_by: certificateIssuerResult.value }
          : {}),
        ...(certificateDateResult.value
          ? {
              date_from: certificateDateResult.value,
              date_to: certificateDateResult.value,
            }
          : {}),
      })
      .eq("id", pdsLearningDevelopmentId)
      .eq("pds_version_id", pdsDraftVersionId);
    if (pdsUpdate.error) {
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message:
          "The linked training entry could not be synced to your PDS draft. Refresh and try again.",
      };
    }
    pdsSynced = true;
  }

  let pdsEducationDraftVersionId: string | null = null;
  let pdsEducationRowSnapshot: PdsEducationRow | null = null;
  let pdsEducationCreatedId: string | null = null;
  let pdsEducationDraftDataSnapshot: Json | undefined;
  let pdsEducationDraftDataUpdated = false;

  async function rollbackPdsEducationSync() {
    let rollbackSucceeded = true;

    if (
      pdsEducationDraftDataUpdated &&
      pdsEducationDraftVersionId &&
      pdsEducationDraftDataSnapshot !== undefined
    ) {
      const previousDraft = asJsonRecord(pdsEducationDraftDataSnapshot);
      const previousStepThree = asJsonRecord(previousDraft["3"]);
      const { data, error } = await applicantSupabase.rpc(
        "save_pds_step_draft_v2",
        {
          p_pds_version_id: pdsEducationDraftVersionId,
          p_step_number: 3,
          p_payload: previousStepThree,
        },
      );
      if (error || !data) rollbackSucceeded = false;
    }

    if (pdsEducationRowSnapshot && pdsEducationDraftVersionId) {
      const restoreEducation: TablesUpdate<"pds_education"> = {
        level: pdsEducationRowSnapshot.level,
        school_name: pdsEducationRowSnapshot.school_name,
        degree_course: pdsEducationRowSnapshot.degree_course,
        period_from: pdsEducationRowSnapshot.period_from,
        period_to: pdsEducationRowSnapshot.period_to,
        highest_level_units_earned:
          pdsEducationRowSnapshot.highest_level_units_earned,
        college_degree_completed:
          pdsEducationRowSnapshot.college_degree_completed,
        year_graduated: pdsEducationRowSnapshot.year_graduated,
        honors_received: pdsEducationRowSnapshot.honors_received,
        graduate_degree_type: pdsEducationRowSnapshot.graduate_degree_type,
        graduate_degree_completed:
          pdsEducationRowSnapshot.graduate_degree_completed,
        graduate_units_earned: pdsEducationRowSnapshot.graduate_units_earned,
        sort_order: pdsEducationRowSnapshot.sort_order,
        qualification_level: pdsEducationRowSnapshot.qualification_level,
      };
      const { data, error } = await applicantSupabase
        .from("pds_education")
        .update(restoreEducation)
        .eq("id", pdsEducationRowSnapshot.id)
        .eq("pds_version_id", pdsEducationDraftVersionId)
        .select("id")
        .maybeSingle();
      if (error || !data) rollbackSucceeded = false;
    } else if (pdsEducationCreatedId && pdsEducationDraftVersionId) {
      const { data, error } = await applicantSupabase
        .from("pds_education")
        .delete()
        .eq("id", pdsEducationCreatedId)
        .eq("pds_version_id", pdsEducationDraftVersionId)
        .select("id")
        .maybeSingle();
      if (error || !data) rollbackSucceeded = false;
    }

    return rollbackSucceeded;
  }

  if (
    pdsEducationNeedsSync &&
    currentHighestEducationLevel &&
    educationDetails
  ) {
    let draftVersionId = activePds?.status === "DRAFT" ? activePds.id : null;
    if (activePds?.status === "SUBMITTED") {
      const { data: clonedDraftId, error: cloneError } =
        await applicant.supabase.rpc("clone_pds_version");
      if (cloneError || !clonedDraftId) {
        await admin.storage.from("applicant-documents").remove([filePath]);
        return {
          success: false,
          message:
            "A PDS update draft could not be prepared. Refresh and try again.",
        };
      }
      draftVersionId = clonedDraftId;
    } else if (!activePds) {
      const { data: initialDraftId, error: initialDraftError } =
        await applicant.supabase.rpc("create_initial_pds_draft");
      if (initialDraftError || !initialDraftId) {
        await admin.storage.from("applicant-documents").remove([filePath]);
        return {
          success: false,
          message: "A PDS draft could not be prepared. Refresh and try again.",
        };
      }
      draftVersionId = initialDraftId;
    }

    if (!draftVersionId) {
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message: "Your PDS does not have an editable draft.",
      };
    }
    pdsEducationDraftVersionId = draftVersionId;

    const { data: draftPds, error: draftPdsError } = await applicant.supabase
      .from("pds_versions")
      .select("id, draft_data")
      .eq("id", draftVersionId)
      .eq("status", "DRAFT")
      .maybeSingle();
    if (draftPdsError || !draftPds) {
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message:
          "The editable PDS draft could not be loaded. Refresh and try again.",
      };
    }
    pdsEducationDraftDataSnapshot = draftPds.draft_data;

    const { data: draftEducationRows, error: draftEducationError } =
      await applicant.supabase
        .from("pds_education")
        .select("*")
        .eq("pds_version_id", draftVersionId)
        .order("sort_order");
    if (draftEducationError) {
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message:
          "PDS education details could not be loaded. Refresh and try again.",
      };
    }

    const existingEducation =
      currentHighestEducationLevel === "COLLEGE"
        ? (draftEducationRows?.find((row) => row.level === "COLLEGE") ?? null)
        : null;
    pdsEducationRowSnapshot = existingEducation;
    const educationValues = {
      level: currentHighestEducationLevel,
      school_name: educationDetails.school_name,
      degree_course: educationDetails.degree_course,
      period_from: educationDetails.period_from,
      period_to: educationDetails.period_to,
      highest_level_units_earned:
        currentHighestEducationLevel === "COLLEGE"
          ? educationDetails.highest_level_units_earned
          : null,
      college_degree_completed:
        currentHighestEducationLevel === "COLLEGE"
          ? educationDetails.college_degree_completed
          : null,
      honors_received: educationDetails.honors_received,
      graduate_degree_type: educationDetails.graduate_degree_type,
      graduate_degree_completed: educationDetails.graduate_degree_completed,
      graduate_units_earned: educationDetails.graduate_units_earned,
    };

    let savedEducation: PdsEducationRow | null = null;
    if (existingEducation) {
      const { data, error } = await applicant.supabase
        .from("pds_education")
        .update(educationValues)
        .eq("id", existingEducation.id)
        .eq("pds_version_id", draftVersionId)
        .select("*")
        .single();
      if (error || !data) {
        const rolledBack = await rollbackPdsEducationSync();
        await admin.storage.from("applicant-documents").remove([filePath]);
        return {
          success: false,
          message: rolledBack
            ? "TOR education details could not be saved to your PDS draft."
            : "The PDS draft could not be updated or reverted. Review its education details before retrying.",
        };
      }
      savedEducation = data;
    } else {
      const nextSortOrder =
        (draftEducationRows ?? []).reduce(
          (currentMax, row) => Math.max(currentMax, row.sort_order),
          0,
        ) + 1;
      const insertEducation: TablesInsert<"pds_education"> = {
        ...educationValues,
        pds_version_id: draftVersionId,
        sort_order: nextSortOrder,
      };
      const { data, error } = await applicant.supabase
        .from("pds_education")
        .insert(insertEducation)
        .select("*")
        .single();
      if (error || !data) {
        await admin.storage.from("applicant-documents").remove([filePath]);
        return {
          success: false,
          message:
            "TOR education details could not be saved to your PDS draft.",
        };
      }
      savedEducation = data;
      pdsEducationCreatedId = data.id;
    }

    if (!savedEducation) {
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message: "TOR education details could not be saved to your PDS draft.",
      };
    }
    pdsEducationId = savedEducation.id;

    const updatedDraftData = mergePdsEducationDraftData(
      draftPds.draft_data,
      toPdsEducationDraftRow(savedEducation),
      currentHighestEducationLevel === "GRADUATE_STUDIES",
    );
    const updatedStepThree = asJsonRecord(
      asJsonRecord(updatedDraftData)["3"],
    );
    const { data: savedDraftAt, error: draftDataError } =
      await applicant.supabase.rpc("save_pds_step_draft_v2", {
        p_pds_version_id: draftVersionId,
        p_step_number: 3,
        p_payload: updatedStepThree,
      });
    if (draftDataError || !savedDraftAt) {
      const rolledBack = await rollbackPdsEducationSync();
      await admin.storage.from("applicant-documents").remove([filePath]);
      return {
        success: false,
        message: rolledBack
          ? "TOR education details could not be saved to your PDS draft. Refresh and try again."
          : "The PDS draft could not be updated or reverted. Review its education details before retrying.",
      };
    }
    pdsEducationDraftDataUpdated = true;
    pdsEducationSynced = true;
  }

  const { data: insertedDocument, error: insertError } = await admin
    .from("documents")
    .insert({
      applicant_id: applicant.applicant.id,
      document_type_id: documentTypeId,
      file_path: filePath,
      version,
      replaces_document_id: replacementDocumentId,
      status: "PENDING",
      ...(isTrainingCertificate
        ? {
            certificate_title: certificateTitle,
            certificate_type: certificateTypeResult.value,
            certificate_issuer: certificateIssuerResult.value,
            certificate_date: certificateDateResult.value,
            training_hours: trainingResult.value,
            pds_learning_development_id: pdsLearningDevelopmentId,
          }
        : {}),
      ...(isTranscript
        ? {
            is_graduated:
              educationDetails?.level === "COLLEGE"
                ? educationDetails.college_degree_completed
                : educationDetails?.graduate_degree_completed ?? null,
            total_units: isManualGraduateStudies
              ? unitsResult.value
              : educationDetails?.graduate_degree_completed === false
                ? educationDetails.graduate_units_earned
                : null,
            pds_education_id: pdsEducationId,
            current_highest_education_level: currentHighestEducationLevel,
            education_details: educationDetails,
          }
        : {}),
      ...(hasOcrInput
        ? {
            ocr_training_hours: ocrTrainingHours,
            ocr_total_units: ocrTotalUnits,
            ocr_confidence: ocrConfidence,
            ocr_processed_at: new Date().toISOString(),
          }
        : {}),
    })
    .select("status")
    .single();

  if (insertError) {
    if (pdsSyncSnapshot) {
      const { error: rollbackError } = await applicant.supabase
        .from("pds_learning_development")
        .update({
          title: pdsSyncSnapshot.title,
          date_from: pdsSyncSnapshot.date_from,
          date_to: pdsSyncSnapshot.date_to,
          hours: pdsSyncSnapshot.hours,
          conducted_by: pdsSyncSnapshot.conducted_by,
        })
        .eq("id", pdsSyncSnapshot.id)
        .eq("pds_version_id", pdsSyncSnapshot.pds_version_id);
      if (rollbackError) {
        await admin.storage.from("applicant-documents").remove([filePath]);
        return {
          success: false,
          message:
            "The document could not be saved, and the PDS draft sync could not be reverted. Review your PDS draft before retrying.",
        };
      }
    }
    const educationRollbackSucceeded = pdsEducationSynced
      ? await rollbackPdsEducationSync()
      : true;
    await admin.storage.from("applicant-documents").remove([filePath]);
    if (!educationRollbackSucceeded) {
      return {
        success: false,
        message:
          "The document could not be saved, and the PDS education update could not be reverted. Review your PDS draft before retrying.",
      };
    }
    return {
      success: false,
      message:
        "The document record could not be saved. Refresh before trying again.",
    };
  }

  revalidatePath("/applicant/documents");
  revalidatePath("/applicant/dashboard");
  revalidatePath("/applicant/pds");
  revalidatePath("/document-reviewer/documents");
  return {
    success: true,
    version,
    pdsSynced,
    pdsEducationSynced,
    submittedForReview: insertedDocument?.status === "FOR_REVIEW",
  };
}
