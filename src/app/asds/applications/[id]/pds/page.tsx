import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { getAsdsContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "ASDS applicant Personal Data Sheet",
  "Access the Personal Data Sheet submitted for this application.",
);

export default async function AsdsPdsPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, asds] = await Promise.all([params, getAsdsContext()]);
  if (!asds) redirect("/");
  redirect(`/asds/applications/${id}/pds/download`);
}
