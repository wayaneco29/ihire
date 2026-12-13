import Link from "next/link";
import { redirect } from "next/navigation";
import { NotificationList } from "@/components/notifications/NotificationList";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { createClient } from "@/lib/supabase/server";

export async function NotificationsPageContent({
  searchParams,
  basePath,
}: Readonly<{
  searchParams: Promise<{ page?: string | string[] }>;
  basePath: "/notifications" | "/school-work/notifications";
}>) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) redirect("/");

  const { page: rawPage } = await searchParams;
  const requestedPage = Number(
    Array.isArray(rawPage) ? (rawPage[0] ?? "1") : (rawPage ?? "1"),
  );
  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize = 50;
  const [notificationsResult, countResult, applicationCountResult, documentCountResult] =
    await Promise.all([
      supabase
        .from("notifications")
        .select("id, user_id, type, title, body, link, is_read, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("type", "APPLICATION_STATUS"),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("type", "DOCUMENT_STATUS"),
    ]);
  const totalCount = countResult.count ?? 0;
  const countsUnavailable = Boolean(
    countResult.error || applicationCountResult.error || documentCountResult.error,
  );

  return (
      <div className="mx-auto">
        <PageHeader
          description="Updates about your account, applications, and documents."
          title="Notifications"
        />
        {notificationsResult.error || countsUnavailable ? (
          <div className="mt-7">
            <EmptyState
              description="Refresh the page to try loading your notifications again."
              title="Notifications temporarily unavailable"
            />
          </div>
        ) : (
          <>
            <NotificationList
              key={(notificationsResult.data ?? [])
                .map(
                  (notification) => `${notification.id}:${notification.is_read}`,
                )
                .join("|")}
              notifications={notificationsResult.data ?? []}
              counts={{
                all: totalCount,
                applications: applicationCountResult.count ?? 0,
                documents: documentCountResult.count ?? 0,
                documentsNeedingResubmission: 0,
              }}
            />
            {totalCount > pageSize && (
              <nav
                aria-label="Notification pages"
                className="mt-8 flex justify-center gap-3"
              >
                {page > 1 && (
                  <Link
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold text-primary hover:bg-panel-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    href={`${basePath}?page=${page - 1}`}
                  >
                    Newer notifications
                  </Link>
                )}
                {page * pageSize < totalCount && (
                  <Link
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold text-primary hover:bg-panel-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    href={`${basePath}?page=${page + 1}`}
                  >
                    Show older notifications
                  </Link>
                )}
              </nav>
            )}
          </>
        )}
      </div>
  );
}
