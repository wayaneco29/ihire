import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getHrContext } from "@/lib/auth/server";
import { JobEvaluationSchedulesManager } from "./JobEvaluationSchedulesManager";

export default async function HrSchedulesPage() {
  const hr = await getHrContext();
  if (!hr) redirect("/");

  const [postingsResult, schoolsResult] = await Promise.all([
    hr.supabase
      .from("job_postings")
      .select("id, title, status, evaluation_scheduled_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true }),
    hr.supabase
      .from("v_hr_school_directory")
      .select("school_id", { count: "exact", head: true }),
  ]);

  if (postingsResult.error || schoolsResult.error) {
    return (
      <EmptyState
        description="Refresh the page to load job postings and their evaluation schedules."
        title="Evaluation schedules unavailable"
      />
    );
  }

  // Keep the server render and client hydration countdowns in sync.
  // eslint-disable-next-line react-hooks/purity
  const initialNow = Date.now();

  return (
    <>
      <PageHeader
        description="Set an evaluation start for each job posting. Every school evaluating applicants for that posting follows the same date and time."
        eyebrow="Human resources"
        title="Job evaluation schedules"
      />
      <div className="mt-6">
        <JobEvaluationSchedulesManager
          initialNow={initialNow}
          postings={postingsResult.data ?? []}
          schoolCount={schoolsResult.count ?? 0}
        />
      </div>
    </>
  );
}
