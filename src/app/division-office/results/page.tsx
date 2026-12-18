import Link from "next/link";
import { redirect } from "next/navigation";
import { createPageMetadata } from "@/lib/metadata";
import { getDivisionAssessorContext } from "@/lib/auth/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DivisionCarTable, type CarRow } from "@/app/hr/postings/[id]/division-results/DivisionCarTable";

export const metadata = createPageMetadata("Division comparative results", "Review non-teaching comparative assessment results.");

export default async function DivisionResultsPage({ searchParams }: { searchParams: Promise<{ job?: string; position?: string }> }) {
  const context = await getDivisionAssessorContext();
  if (!context) redirect("/");
  const { job, position } = await searchParams;
  if (!job || !position || !/^[0-9a-f-]{36}$/i.test(job) || !/^[0-9a-f-]{36}$/i.test(position)) redirect("/division-office");
  const [car, positionResult, link] = await Promise.all([
    context.supabase.rpc("get_division_car", { p_job_id: job, p_position_id: position }),
    context.supabase.from("positions").select("title").eq("id", position).maybeSingle(),
    context.supabase.from("job_posting_positions").select("weight_profile_id").eq("job_id", job).eq("position_id", position).maybeSingle(),
  ]);
  if (car.error) redirect("/division-office");
  const weights = link.data ? await context.supabase.from("position_criterion_weights").select("criterion_id, points").eq("profile_id", link.data.weight_profile_id) : { data: [], error: null };
  const criteria = weights.data?.length ? await context.supabase.from("position_criteria").select("id, criterion_key, title, display_order").in("id", weights.data.map((item) => item.criterion_id)).order("display_order") : { data: [], error: null };
  const fields = (criteria.data ?? []).map((item) => ({ key: item.criterion_key, title: item.title, maximum: weights.data?.find((weight) => weight.criterion_id === item.id)?.points ?? 0 }));
  return <main className="mx-auto max-w-7xl space-y-6 p-6"><Link className="text-sm font-semibold text-primary underline" href="/division-office">Back to assessments</Link><PageHeader title="Comparative assessment results" eyebrow="Division Office · Non-teaching" description={positionResult.data?.title ?? "Position"} />{link.error || weights.error || criteria.error ? <p role="alert">Results could not be loaded. Refresh and try again.</p> : <DivisionCarTable editable={false} jobId={job} positionTitle={positionResult.data?.title ?? "Position"} rows={(car.data ?? []) as unknown as CarRow[]} criteria={fields} />}</main>;
}
