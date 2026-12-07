import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getHrContext } from "@/lib/auth/server";
import { SchoolDirectory } from "./SchoolDirectory";

export default async function HrSchoolsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ coverage?: string | string[] }>;
}>) {
  const [hr, params] = await Promise.all([getHrContext(), searchParams]);
  if (!hr) redirect("/");

  const [schoolResult, evaluatorResult] = await Promise.all([
    hr.supabase
      .from("v_hr_school_directory")
      .select("school_id, iad, district, school_code, name, level, sector, latitude, longitude, coordinate_precision, is_active, evaluator_id, evaluator_email")
      .order("iad")
      .order("district")
      .order("name"),
    hr.supabase
      .from("v_hr_school_evaluator_accounts")
      .select("evaluator_id, email, work_school_id")
      .order("email"),
  ]);

  if (schoolResult.error || evaluatorResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading the school directory and evaluator accounts again."
        title="School directory unavailable"
      />
    );
  }

  const coverage = Array.isArray(params.coverage) ? params.coverage[0] : params.coverage;

  return (
    <>
      <PageHeader
        description="Assign an evaluator to each school. Evaluators can view applications after submission; scoring and document actions unlock when HR schedules that job posting. Required document verification stays with the Document Reviewer."
        eyebrow="Human resources"
        title="Schools and evaluator coverage"
      />
      <div className="mt-6 rounded-lg border border-primary/15 bg-primary/5 p-4 text-sm leading-6 text-muted">
        <p className="font-semibold text-ink">School evaluator role</p>
        <p className="mt-1">
          A principal, school head, or other authorized staff member can serve. DepEd employees who report this school during signup appear in its list; assigning them here activates evaluator access for their school. Existing School evaluator accounts remain eligible when their recorded school matches.
        </p>
      </div>
      <div className="mt-5">
        <SchoolDirectory
          evaluators={evaluatorResult.data ?? []}
          initialUnassignedOnly={coverage === "unassigned"}
          schools={schoolResult.data ?? []}
        />
      </div>
    </>
  );
}
