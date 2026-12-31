"use client";

import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { UserNotificationItem } from "@/services/notification.service";

interface NotificationsCenterClientProps {
  items: UserNotificationItem[];
}

export function NotificationsCenterClient({
  items,
}: NotificationsCenterClientProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const unreadCount = items.filter((i) => !i.isRead).length;

  async function markRead(notificationId?: string) {
    setBusyId(notificationId ?? "all");
    setError(null);
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notificationId ? { notificationId } : {}),
      });
      if (!response.ok) {
        setError("Could not update notification status.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while updating notifications.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600">
          Showing {items.length} recent notification(s) · {unreadCount} unread
        </p>
        {unreadCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busyId !== null}
            onClick={() => void markRead()}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark All Read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-900">
            You&apos;re all caught up
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Booking status updates, payment verifications, match reminders, and
            support responses will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <article
              key={item.id}
              className={`rounded-xl border p-4 shadow-xs transition-colors ${
                item.isRead
                  ? "border-slate-200 bg-white"
                  : "border-emerald-200 bg-emerald-50/40"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </h2>
                    {!item.isRead && <Badge variant="info">New</Badge>}
                    <Badge variant="neutral">
                      {item.eventType.replaceAll("_", " ")}
                    </Badge>
                  </div>
                  <p className="text-xs leading-5 text-slate-700">
                    {item.body}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatDhakaDateTime(item.createdAt)} (Asia/Dhaka)
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.actionUrl && (
                    <Link
                      href={item.actionUrl}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Open
                    </Link>
                  )}
                  {!item.isRead && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busyId === item.id}
                      onClick={() => void markRead(item.id)}
                    >
                      Mark Read
                    </Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
