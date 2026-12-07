import "server-only";
import type { UserRole } from "@/constants/roles";
import { createClient } from "@/lib/supabase/server";

async function hasRole(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  role: UserRole,
) {
  const { data, error } = await supabase
    .from("profile_roles")
    .select("role")
    .eq("profile_id", profileId)
    .eq("role", role)
    .maybeSingle();
  return !error && Boolean(data);
}

export async function getSuperAdminContext() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return null;

  if (!(await hasRole(supabase, user.id, "SUPER_ADMIN"))) return null;

  return { supabase, user };
}

export const getAdminContext = getSuperAdminContext;

export async function getApplicantContext() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return null;
  const { data: otpVerified, error: otpError } = await supabase.rpc("is_applicant_session_verified");
  if (otpError || !otpVerified) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role, has_submitted_pds")
    .eq("id", user.id)
    .maybeSingle();
  if (
    !profile ||
    (!(await hasRole(supabase, user.id, "APPLICANT"))
      && !(await hasRole(supabase, user.id, "DEPED_EMPLOYEE")))
  ) return null;

  const { data: applicant } = await supabase
    .from("applicants")
    .select("id, applicant_number")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!applicant) return null;

  return { supabase, user, profile, applicant };
}

export async function getEvaluatorContext() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return null;
  if (!(await hasRole(supabase, user.id, "EVALUATOR"))) {
    if (!(await hasRole(supabase, user.id, "DEPED_EMPLOYEE"))) return null;
    const { data: assignment, error: assignmentError } = await supabase
      .from("school_evaluator_assignments")
      .select("school_id")
      .eq("evaluator_id", user.id)
      .limit(1)
      .maybeSingle();
    if (assignmentError || !assignment) return null;
  }

  return { supabase, user };
}

export async function getDocumentReviewerContext() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return null;
  if (!(await hasRole(supabase, user.id, "DOCUMENT_REVIEWER"))) return null;

  return { supabase, user };
}

export async function getHrContext() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return null;
  if (!(await hasRole(supabase, user.id, "HR"))) return null;

  return { supabase, user };
}

export async function getSdsContext() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !(await hasRole(supabase, user.id, "SDS"))) return null;
  return { supabase, user };
}

export async function getAsdsContext() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !(await hasRole(supabase, user.id, "ASDS"))) return null;
  return { supabase, user };
}
