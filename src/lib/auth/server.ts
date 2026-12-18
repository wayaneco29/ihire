import "server-only";
import type { User } from "@supabase/supabase-js";
import type { UserRole } from "@/constants/roles";
import { isSchoolRole, type SchoolRole } from "@/constants/school-roles";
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

export async function getDivisionAssessorContext() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !(await hasRole(supabase, user.id, "DIVISION_ASSESSOR"))) return null;
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("is_active").eq("id", user.id).maybeSingle();
  if (profileError || !profile?.is_active) return null;
  return { supabase, user };
}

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
    .select("id, role, has_submitted_pds, is_deped_employee")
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

export async function getEvaluatorContext(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: User;
} | null> {
  return null;
}

export async function getSchoolWorkspaceContext() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const { data, error: workspaceError } = await supabase.rpc("get_my_school_workspace");
  const workspace = data?.[0];
  if (workspaceError || !workspace) return null;
  return {
    supabase,
    user,
    schoolId: workspace.school_id,
    schoolName: workspace.school_name,
    isHead: workspace.is_head,
    schoolRoles: workspace.school_roles.filter(isSchoolRole) as SchoolRole[],
  };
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
