import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { StaffJobPostingsPage } from "@/components/application/StaffPostingWorkflowPages";
import { getSdsContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "SDS job postings",
  "Review job postings and applicant progress in the SDS workspace.",
);

export default async function SdsPostingsPage() {
  const sds = await getSdsContext();
  if (!sds) redirect("/");
  return <StaffJobPostingsPage basePath="/sds" supabase={sds.supabase} workspace="SDS" />;
}
