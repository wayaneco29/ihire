import Link from "next/link";
import { redirect } from "next/navigation";
import { createPageMetadata } from "@/lib/metadata";
import { getHrContext } from "@/lib/auth/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DivisionCarTable, type CarRow } from "./DivisionCarTable";

export const metadata = createPageMetadata("Division CAR results", "Review and export comparative assessment results for non-teaching positions.");

export default async function DivisionResultsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ position?: string }> }) {
  const hr = await getHrContext();
  if (!hr) redirect("/");
  const { id } = await params;
  const query = await searchParams;
  const posting = await hr.supabase.from("job_postings").select("id, title, hr_id").eq("id", id).maybeSingle();
  if (posting.error || !posting.data || posting.data.hr_id !== hr.user.id) redirect("/hr/postings");
  const links = await hr.supabase.from("job_posting_positions").select("position_id, weight_profile_id").eq("job_id", id);
  const positions = links.data?.length ? await hr.supabase.from("positions").select("id, title, application_type(name)").in("id", links.data.map((item) => item.position_id)) : { data: [], error: null };
  const nonTeaching = (positions.data ?? []).filter((item) => item.application_type?.name === "non-teaching");
  const positionId = nonTeaching.some((item) => item.id === query.position) ? query.position! : nonTeaching[0]?.id;
  const profileId = links.data?.find((item) => item.position_id === positionId)?.weight_profile_id;
  const [car, weights] = await Promise.all([
    positionId ? hr.supabase.rpc("get_division_car", { p_job_id: id, p_position_id: positionId }) : Promise.resolve({ data: [], error: null }),
    profileId ? hr.supabase.from("position_criterion_weights").select("criterion_id, points").eq("profile_id", profileId) : Promise.resolve({ data: [], error: null }),
  ]);
  const criteria = weights.data?.length ? await hr.supabase.from("position_criteria").select("id, criterion_key, title, display_order").in("id", weights.data.map((item) => item.criterion_id)).order("display_order") : { data: [], error: null };
  const criteriaWithMaximum = (criteria.data ?? []).map((criterion) => ({ key: criterion.criterion_key, title: criterion.title, maximum: weights.data?.find((weight) => weight.criterion_id === criterion.id)?.points ?? 0 }));
  return <main className="mx-auto max-w-7xl space-y-6 p-6"><Link className="text-sm font-semibold text-primary underline" href={`/hr/postings/${id}`}>Back to posting</Link><PageHeader title="Comparative assessment results" eyebrow="Division Office · Non-teaching" description={posting.data.title} />
    <form method="get" className="rounded-lg border border-line bg-panel p-4"><label className="text-sm font-semibold">Position<select className="ml-3 min-h-10 rounded-lg border border-line bg-panel px-3" defaultValue={positionId} name="position">{nonTeaching.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><button className="ml-3 min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary" type="submit">View</button></form>
    {links.error || positions.error || car.error || weights.error || criteria.error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4">Results could not be loaded. Refresh and try again.</p> : !positionId ? <p className="text-sm text-muted">This posting has no non-teaching positions.</p> : <DivisionCarTable jobId={id} positionTitle={nonTeaching.find((item) => item.id === positionId)?.title ?? "Position"} rows={(car.data ?? []) as CarRow[]} criteria={criteriaWithMaximum} />}
  </main>;
}
