import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { getSdsContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "SDS applicant Personal Data Sheet",
  "Access the Personal Data Sheet submitted for this application.",
);

export default async function SdsPdsPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, sds] = await Promise.all([params, getSdsContext()]);
  if (!sds) redirect("/");
  redirect(`/sds/applications/${id}/pds/download`);
}
