import "server-only";

import { mapPostgresError } from "@/lib/errors";
import { dispatchExternalNotification } from "@/lib/notifications/provider";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { requireAuth } from "@/services/auth-context.service";

export interface UserNotificationItem {
  id: string;
  eventType: string;
  channel: string;
  title: string;
  body: string;
  actionUrl: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export async function listUserNotifications(
  limit = 60,
): Promise<UserNotificationItem[]> {
  const user = await requireAuth();
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("notifications")
    .select(
      "id, event_type, channel, title, body, action_url, is_read, read_at, created_at",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((n) => ({
    id: n.id,
    eventType: n.event_type,
    channel: n.channel,
    title: n.title,
    body: n.body,
    actionUrl: n.action_url,
    isRead: n.is_read,
    readAt: n.read_at,
    createdAt: n.created_at,
  }));
}

export async function getUnreadNotificationCount(): Promise<number> {
  const user = await requireAuth();
  const supabase = await createSupabaseServerClient();

  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  if (error) throw mapPostgresError(error);
  return count ?? 0;
}

export async function markUserNotificationsRead(notificationId?: string) {
  const user = await requireAuth();
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("is_read", false);

  if (notificationId) {
    query = query.eq("id", notificationId);
  }

  const { error } = await query;
  if (error) throw mapPostgresError(error);

  return { updated: true };
}

/**
 * Non-blocking transactional external dispatch (Email/SMS) for any marketplace event.
 * Respects `platform_settings.notification_preferences` and configured provider env vars.
 * Never throws so core database transactions remain rock-solid.
 */
export async function notifyUserExternally(params: {
  userId: string;
  subject: string;
  body: string;
}): Promise<void> {
  try {
    const adminClient = createSupabaseAdminClient();
    const [prefsRes, userRes] = await Promise.all([
      adminClient
        .from("platform_settings")
        .select("value")
        .eq("key", "notification_preferences")
        .maybeSingle(),
      adminClient
        .from("users")
        .select("email, phone")
        .eq("id", params.userId)
        .maybeSingle(),
    ]);

    const prefs = (prefsRes.data?.value ?? {}) as {
      emailEnabled?: boolean;
      smsEnabled?: boolean;
    };
    const user = userRes.data;
    if (!user) return;

    await dispatchExternalNotification({
      email: prefs.emailEnabled ? user.email : null,
      phone: prefs.smsEnabled ? user.phone : null,
      subject: params.subject,
      body: params.body,
    });
  } catch (error) {
    // External notification failures must never interrupt primary booking/payment operations,
    // but configuration failures must always be logged explicitly.
    console.error("[external-notification-skipped]", {
      userId: params.userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Runs the idempotent upcoming-booking reminder sweep via PostgreSQL RPC and
 * fans out optional external Email/SMS notifications through the provider abstraction.
 */
export async function runUpcomingBookingReminders(windowMinutes = 120) {
  const adminClient = createSupabaseAdminClient();
  const { data, error } = await adminClient.rpc(
    "engine_send_upcoming_booking_reminders",
    {
      p_window_minutes: windowMinutes,
    },
  );

  if (error) throw mapPostgresError(error);
  const reminders = Array.isArray(data) ? data : [];

  let externalDispatches = 0;
  for (const item of reminders) {
    const startDhaka = formatDhakaDateTime(item.slot_start);
    const results = await dispatchExternalNotification({
      email: item.customer_email,
      phone: item.customer_phone,
      subject: `Upcoming Turf Match Reminder (${item.booking_reference})`,
      body: `Your confirmed session at ${item.turf_name} starts on ${startDhaka} (Asia/Dhaka). Please arrive 10 minutes early.`,
    });
    if (results.some((r) => r.status === "sent")) {
      externalDispatches += 1;
    }
  }

  return {
    remindersCreated: reminders.length,
    externalDispatches,
  };
}
