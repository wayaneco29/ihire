import { createPageMetadata } from "@/lib/metadata";
import { AppShell } from "@/components/layout/AppShell";
import { NotificationsPageContent } from "@/components/notifications/NotificationsPageContent";

export const metadata = createPageMetadata(
  "Notifications",
  "Read your latest recruitment updates and workspace notifications.",
);

export default function NotificationsPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ page?: string | string[] }> }>) {
  return (
    <AppShell>
      <NotificationsPageContent searchParams={searchParams} basePath="/notifications" />
    </AppShell>
  );
}
