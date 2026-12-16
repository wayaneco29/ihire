import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { StaffJobPostingApplicantsPage } from "@/components/application/StaffPostingWorkflowPages";
import { getSdsContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "SDS posting applicants",
  "Review applicants and recruitment decisions for this job posting.",
);

export default async function SdsPostingApplicantsPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const [{ id }, sds] = await Promise.all([params, getSdsContext()]);
  if (!sds) redirect("/");
  return (
    <StaffJobPostingApplicantsPage
      basePath="/sds"
      postingId={id}
      supabase={sds.supabase}
      workspace="SDS"
    />
  );
}
