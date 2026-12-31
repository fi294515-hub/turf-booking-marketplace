"use client";

import { Bell, CheckCheck, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { OwnerNotificationItem } from "@/services/owner-dashboard.service";

interface OwnerNotificationsClientProps {
  notifications: OwnerNotificationItem[];
}

export function OwnerNotificationsClient({
  notifications,
}: OwnerNotificationsClientProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  async function markRead(notificationId?: string) {
    setBusy(true);
    try {
      await fetch("/api/owner/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notificationId ? { notificationId } : {}),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Owner Notifications
          </h1>
          <p className="text-sm text-slate-600">
            Booking requests, payment submissions, cancellations, and commission
            updates.
          </p>
        </div>
        {unreadCount > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => markRead()}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Mark all as read ({unreadCount})
          </Button>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-900">
            No notifications yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            You will receive alerts here whenever customers submit booking
            requests or payment proofs.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {notifications.map((item) => (
            <li
              key={item.id}
              className={
                item.isRead
                  ? "rounded-xl border border-slate-200 bg-white p-4"
                  : "rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </h2>
                    {!item.isRead ? <Badge variant="success">New</Badge> : null}
                  </div>
                  <p className="text-sm text-slate-700">{item.body}</p>
                  <p className="text-xs text-slate-500">
                    {formatDhakaDateTime(item.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {item.actionUrl ? (
                    <Link
                      href={item.actionUrl}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Open
                    </Link>
                  ) : null}
                  {!item.isRead ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => markRead(item.id)}
                    >
                      Mark read
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
