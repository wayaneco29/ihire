import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { StaffApplicationDetailPage } from "@/components/application/StaffApplicationPages";
import { getAsdsContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "ASDS application details",
  "Review applicant qualifications, evaluation results, and hiring progress.",
);

export default async function AsdsApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, asds] = await Promise.all([params, getAsdsContext()]);
  if (!asds) redirect("/");
  return <StaffApplicationDetailPage applicationId={id} basePath="/asds" supabase={asds.supabase} canHire={false} />;
}
