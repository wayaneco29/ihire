import { createPageMetadata } from "@/lib/metadata";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "Role access update",
  "View changes to your evaluator access and school review workspace.",
);

export default async function RetiredEvaluatorPage() {
  const workspace = await getSchoolWorkspaceContext();
  if (workspace) {
    return (
      <main className="mx-auto max-w-3xl p-6 sm:p-10">
        <PageHeader
          eyebrow="Role update"
          title="School review has moved"
          description="The Evaluator role has been replaced by school assigned review roles."
        />
        <p className="mt-5 text-sm leading-6 text-muted">
          Open your school workspace to see applications assigned to you. Your School Head manages the school review roster.
        </p>
        <Link className="mt-5 inline-flex min-h-11 items-center rounded-sm bg-primary px-4 font-semibold text-on-primary" href="/school-work">
          Open school workspace
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-6 sm:p-10">
      <PageHeader
        eyebrow="Role update"
        title="Evaluator access has ended"
        description="School review now uses Document Reviewer, Demo Teaching Scorer, NCOI Scorer, and Assessment Scorer assignments managed by a School Head."
      />
      <p className="mt-5 text-sm leading-6 text-muted">
        Contact your school’s School Head or HR to be added to the correct school role.
      </p>
    </main>
  );
}
