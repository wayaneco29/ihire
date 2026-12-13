import { AppShell } from "@/components/layout/AppShell";
import { NotificationsPageContent } from "@/components/notifications/NotificationsPageContent";

export default function NotificationsPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ page?: string | string[] }> }>) {
  return (
    <AppShell>
      <NotificationsPageContent searchParams={searchParams} basePath="/notifications" />
    </AppShell>
  );
}
