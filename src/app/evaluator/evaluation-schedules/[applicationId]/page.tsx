import { notFound, redirect } from "next/navigation";

export default async function EvaluationScheduleDetailPage({
  params,
}: Readonly<{
  params: Promise<{ applicationId: string }>;
}>) {
  const { applicationId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) notFound();
  redirect(`/evaluator/applications/${applicationId}`);
}
