import { createPageMetadata } from "@/lib/metadata";
import { notFound, redirect } from "next/navigation";

export const metadata = createPageMetadata(
  "Applicant evaluation schedule",
  "Access the application assigned to you for evaluation.",
);

export default async function EvaluationScheduleDetailPage({
  params,
}: Readonly<{
  params: Promise<{ applicationId: string }>;
}>) {
  const { applicationId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) notFound();
  redirect(`/evaluator/applications/${applicationId}`);
}
