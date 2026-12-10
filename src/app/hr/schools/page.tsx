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

  const [schoolResult, headAccountsResult] = await Promise.all([
    hr.supabase
      .from("v_hr_school_directory")
      .select("school_id, iad, district, school_code, name, level, sector, latitude, longitude, coordinate_precision, is_active, school_head_id, school_head_name, school_head_email")
      .order("iad")
      .order("district")
      .order("name"),
    hr.supabase
      .from("v_hr_school_head_accounts")
      .select("head_id, email, staff_display_name, work_school_id")
      .order("email"),
  ]);

  if (schoolResult.error || headAccountsResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading the school directory and eligible DepEd employee accounts again."
        title="School directory unavailable"
      />
    );
  }

  const coverage = Array.isArray(params.coverage) ? params.coverage[0] : params.coverage;

  return (
    <>
      <PageHeader
        description="Assign a School Head to each school. School Heads build the school review roster, and only they make the final Qualified or Not Qualified decision."
        eyebrow="Human resources"
        title="Schools and School Heads"
      />
      <div className="mt-6">
        <SchoolDirectory
          accounts={headAccountsResult.data ?? []}
          initialUnassignedOnly={coverage === "unassigned"}
          schools={schoolResult.data ?? []}
        />
      </div>
    </>
  );
}
