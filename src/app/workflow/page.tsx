import Image from "next/image";
import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = {
  title: "Applicant workflow",
  description:
    "Follow the applicant process from account registration through hiring.",
};

export default function ApplicantWorkflowPage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl">
        <PageHeader
          actions={
            <a
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-sm bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              href="/images/applicant-workflow-redesign.png"
              rel="noreferrer"
              target="_blank"
            >
              Open full-size diagram
            </a>
          }
          description="Follow the steps from account setup and application to review and hiring."
          title="Applicant process workflow"
        />
        <Image
          alt="Applicant process workflow: account registration and phone verification, completing the PDS and documents, applying to an open posting, application review and qualification, and the final hiring outcome."
          className="block h-auto w-full"
          height={4875}
          sizes="(max-width: 1024px) 100vw, 80vw"
          src="/images/applicant-workflow-redesign.png"
          width={1700}
        />
      </div>
    </AppShell>
  );
}
