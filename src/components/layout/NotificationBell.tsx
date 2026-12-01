"use client";

import { EmptyState } from "@/components/ui/EmptyState";

import { useState } from "react";
import { BellIcon } from "@heroicons/react/24/outline";
import { Badge, Popover } from "antd";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useNotifications } from "@/context/NotificationContext";
import { formatNotificationText } from "@/utils/format-notification-text";

export function NotificationBell() {
  const router = useRouter();
  const {
    notifications,
    unreadCount,
    loading,
    markingAllAsRead,
    markAsRead,
    markAllAsRead,
    refreshNotifications,
  } = useNotifications();
  const [open, setOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function openNotifications(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen && notifications.length === 0) await refreshNotifications();
  }

  async function openNotification(id: string, link: string | null) {
    const notification = notifications.find((item) => item.id === id);
    if (notification && !notification.is_read) {
      const success = await markAsRead(id);
      if (!success) {
        setActionError(
          "This notification could not be marked as read. Please try again.",
        );
        return;
      }
    }
    setActionError(null);
    setOpen(false);
    if (link?.startsWith("/") && !link.startsWith("//")) router.push(link);
  }

  async function markAllNotificationsAsRead() {
    setActionError(null);
    const success = await markAllAsRead();
    if (!success) {
      setActionError(
        "Notifications could not all be marked as read. Please try again.",
      );
      return;
    }
    router.refresh();
  }

  const content = (
    <div className="notification-popover-content">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-4 py-3">
        <p className="text-sm font-semibold text-ink">Notifications</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-muted">{unreadCount} unread</span>
          {unreadCount > 0 && (
            <Button
              className="hover:!bg-transparent"
              disabled={markingAllAsRead}
              onClick={() => void markAllNotificationsAsRead()}
              type="button"
              variant="ghost"
            >
              {markingAllAsRead ? "Marking…" : "Mark all as read"}
            </Button>
          )}
        </div>
      </div>
      {actionError && (
        <p className="px-4 pt-3 text-xs text-danger" role="alert">
          {actionError}
        </p>
      )}
      <div className="notification-list-scroll">
        {loading ? (
          <div aria-busy="true" className="min-h-24" role="status">
            <span className="sr-only">Loading notifications</span>
            <ul aria-hidden="true" className="divide-y divide-line-subtle">
              {Array.from({ length: 3 }, (_, index) => (
                <li className="space-y-2 px-4 py-4" key={index}>
                  <div className="h-4 w-3/5 animate-pulse rounded bg-panel-muted" />
                  <div className="h-3 w-full animate-pulse rounded bg-panel-muted" />
                  <div className="h-3 w-2/5 animate-pulse rounded bg-panel-muted" />
                </li>
              ))}
            </ul>
          </div>
        ) : notifications.length === 0 ? (
          <EmptyState compact title="No notifications" description="You’re all caught up." />
        ) : (
          <ul className="divide-y divide-line-subtle">
            {notifications.map((notification) => (
              <li key={notification.id}>
                <Button
                  className={`min-h-11 w-full px-4 py-3 text-left transition hover:bg-panel-muted ${notification.is_read ? "" : "bg-primary-light/40"}`}
                  onClick={() =>
                    void openNotification(notification.id, notification.link)
                  }
                  type="button"
                  variant="unstyled"
                >
                  <span className="flex items-start gap-2">
                    {!notification.is_read && (
                      <>
                        <span
                          aria-hidden="true"
                          className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                        />
                        <span className="sr-only">Unread</span>
                      </>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">
                        {formatNotificationText(notification.title)}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-muted">
                        {formatNotificationText(notification.body)}
                      </span>
                      <time
                        className="mt-2 block text-xs text-muted"
                        dateTime={notification.created_at}
                      >
                        {new Date(notification.created_at).toLocaleString()}
                      </time>
                    </span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <Popover
      content={content}
      onOpenChange={(nextOpen) => void openNotifications(nextOpen)}
      open={open}
      placement="bottomRight"
      trigger="click"
    >
      <Button
        aria-expanded={open}
        aria-label={`Notifications, ${unreadCount} unread`}
        className="px-2 text-muted sm:px-5"
        type="button"
        variant="ghost"
      >
        <Badge
          count={unreadCount}
          className="group-hover:text-primary!"
          size="small"
          overflowCount={99}
        >
          <BellIcon className="size-5 text-primary" />
        </Badge>
        <span className="sr-only sm:not-sr-only">Notifications</span>
      </Button>
    </Popover>
  );
}
