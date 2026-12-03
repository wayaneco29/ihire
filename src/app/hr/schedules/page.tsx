import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getHrContext } from "@/lib/auth/server";
import { JobEvaluationSchedulesManager } from "./JobEvaluationSchedulesManager";

export default async function HrSchedulesPage() {
  const hr = await getHrContext();
  if (!hr) redirect("/");

  const { data, error } = await hr.supabase
    .from("job_postings")
    .select("id, title, status, evaluation_scheduled_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: true });

  if (error) {
    return (
      <EmptyState
        description="Refresh the page to load job postings and their evaluation schedules."
        title="Evaluation schedules unavailable"
      />
    );
  }

  return (
    <>
      <PageHeader
        description="Set an evaluation start for each job posting. Every school evaluating applicants for that posting follows the same date and time."
        eyebrow="Human resources"
        title="Job evaluation schedules"
      />
      <div className="mt-6">
        <JobEvaluationSchedulesManager postings={data ?? []} />
      </div>
    </>
  );
}
