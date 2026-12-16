import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { NotificationsPageContent } from "@/components/notifications/NotificationsPageContent";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "School notifications",
  "Read updates and notifications for your school review workspace.",
);

export default async function SchoolNotificationsPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ page?: string | string[] }> }>) {
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace) redirect("/");

  return (
    <NotificationsPageContent
      searchParams={searchParams}
      basePath="/school-work/notifications"
    />
  );
}
