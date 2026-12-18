import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createPageMetadata } from "@/lib/metadata";
import { getDivisionAssessorContext } from "@/lib/auth/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DivisionAssessmentPanel, type DivisionCase } from "./DivisionAssessmentPanel";

export const metadata = createPageMetadata("Division assessment case", "Review evidence, score criteria, and finalize Division Office results.");

export default async function DivisionAssessmentCasePage({ params }: { params: Promise<{ id: string }> }) {
  const context = await getDivisionAssessorContext();
  if (!context) redirect("/");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const response = await context.supabase.rpc("get_division_assessment_case", { p_application_id: id });
  if (response.error || !response.data || typeof response.data !== "object" || Array.isArray(response.data)) notFound();
  const assessment = response.data as unknown as DivisionCase;
  const history = await context.supabase.from("division_score_changes")
    .select("id, criterion_id, old_points, new_points, old_remarks, new_remarks, changed_at")
    .eq("application_id", id).order("changed_at", { ascending: false }).limit(30);
  return <main className="mx-auto max-w-6xl space-y-6 p-6">
    <Link className="text-sm font-semibold text-primary underline" href="/division-office">Back to assessments</Link>
    <PageHeader title={assessment.applicantNumber} eyebrow="Division Office · Non-teaching" description={`${assessment.jobTitle} · ${assessment.positionTitle}`} />
    <DivisionAssessmentPanel assessment={assessment} history={history.data ?? []} />
  </main>;
}
