import Link from "next/link";
import { redirect } from "next/navigation";
import { createPageMetadata } from "@/lib/metadata";
import { getHrContext } from "@/lib/auth/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { AssessorRoster } from "./AssessorRoster";

export const metadata = createPageMetadata("Division assessor assignments", "Assign division-office assessors to non-teaching applications.");

export default async function AssessorAssignmentsPage({ params }: { params: Promise<{ id: string }> }) {
  const hr = await getHrContext();
  if (!hr) redirect("/");
  const { id } = await params;
  const { data: posting, error } = await hr.supabase.from("job_postings")
    .select("id, title, hr_id").eq("id", id).maybeSingle();
  if (error || !posting || posting.hr_id !== hr.user.id) redirect("/hr/postings");
  const [roster, assessors, lead] = await Promise.all([
    hr.supabase.rpc("get_division_assessor_roster", { p_job_id: id }),
    hr.supabase.rpc("get_available_division_assessors"),
    hr.supabase.rpc("get_division_assessment_lead", { p_job_id: id }),
  ]);
  return <main className="mx-auto max-w-5xl space-y-6 p-6"><Link href={`/hr/postings/${id}`} className="text-sm text-primary">Back to posting</Link><PageHeader title="Division assessor assignments" eyebrow="HR workspace" description={posting.title} />{roster.error || assessors.error || lead.error ? <p role="alert">Assignments could not be loaded. Refresh and try again.</p> : <AssessorRoster jobId={id} applications={roster.data ?? []} assessors={assessors.data ?? []} leadId={lead.data ?? null} />}</main>;
}
