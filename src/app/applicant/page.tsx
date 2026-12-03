import { redirect } from "next/navigation";
import { getApplicantContext } from "@/lib/auth/server";

export default async function ApplicantHomePage() {
  const applicant = await getApplicantContext();
  if (!applicant) redirect("/");
  redirect(applicant.profile.has_submitted_pds ? "/applicant/dashboard" : "/applicant/pds");
}
