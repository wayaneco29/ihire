import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { StaffDecisionHistoryPage } from "@/components/application/StaffPostingWorkflowPages";
import { getSdsContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "SDS decision history",
  "Review recruitment decisions and hiring outcomes.",
);

export default async function SdsDecisionHistoryPage() {
  const sds = await getSdsContext();
  if (!sds) redirect("/");
  return <StaffDecisionHistoryPage basePath="/sds" supabase={sds.supabase} workspace="SDS" />;
}
