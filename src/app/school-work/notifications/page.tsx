import { redirect } from "next/navigation";
import { NotificationsPageContent } from "@/components/notifications/NotificationsPageContent";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";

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
