import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { getApplicantContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "Applicant workspace",
  "Access your applicant dashboard and Personal Data Sheet.",
);

export default async function ApplicantHomePage() {
  const applicant = await getApplicantContext();
  if (!applicant) redirect("/");
  redirect(applicant.profile.has_submitted_pds ? "/applicant/dashboard" : "/applicant/pds");
}
