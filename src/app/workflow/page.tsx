import { createPageMetadata } from "@/lib/metadata";
import Image from "next/image";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata = createPageMetadata(
  "Applicant workflow",
  "Follow the applicant process from account registration through hiring.",
);

export default function ApplicantWorkflowPage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl">
        <PageHeader
          actions={
            <a
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-sm bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              href="/images/applicant-workflow-totp.png"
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
          alt="Applicant process workflow: registration collects email, password, and phone for contact; applicants set up Google Authenticator with a QR code and verify a six-digit code; they sign in to complete the PDS and documents, apply to an open posting, and continue through review, qualification, and hiring."
          className="block h-auto w-full"
          height={4875}
          sizes="(max-width: 1024px) 100vw, 80vw"
          src="/images/applicant-workflow-totp.png"
          width={1700}
        />
      </div>
    </AppShell>
  );
}
