import "server-only";

import { ValidationError, mapPostgresError } from "@/lib/errors";
import { dispatchExternalNotification } from "@/lib/notifications/provider";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  CreateAdminApprovalInput,
  DecideAdminApprovalInput,
  UpdateSecurityContactInput,
} from "@/lib/validators/admin-security";
import { recordAuditLog } from "@/services/audit.service";
import {
  requireRecentAdminAuth,
  requireRole,
} from "@/services/auth-context.service";
import type { Json } from "@/types/database";

export interface AdminApprovalRequestItem {
  id: string;
  actionType: string;
  targetUserId: string | null;
  targetEmail: string | null;
  payload: Record<string, unknown>;
  reason: string;
  status: "pending" | "approved" | "rejected" | "expired" | "cancelled";
  requestedBy: string;
  requestedByEmail: string;
  approvedBy: string | null;
  approvedByEmail: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  expiresAt: string;
  executedAt: string | null;
  createdAt: string;
}

export interface AdminSecurityDashboardData {
  bootstrapLocked: boolean;
  securityContactEmail: string;
  activeAdminCount: number;
  admins: {
    id: string;
    email: string;
    fullName: string;
    status: string;
    createdAt: string;
  }[];
  promotableUsers: {
    id: string;
    email: string;
    fullName: string;
    role: string;
  }[];
  approvalRequests: AdminApprovalRequestItem[];
}

/**
 * Dispatches a high-priority security alert to the configured security contact email
 * and records a structured server log entry whenever any admin role or security policy changes.
 */
export async function notifySecurityContact(params: {
  subject: string;
  body: string;
  extraEmails?: string[];
  metadata?: Record<string, unknown>;
}): Promise<void> {
  console.warn("[SECURITY_ALERT]", {
    subject: params.subject,
    body: params.body,
    metadata: params.metadata ?? {},
    timestampUtc: new Date().toISOString(),
  });

  try {
    const adminClient = createSupabaseAdminClient();
    const { data } = await adminClient
      .from("platform_settings")
      .select("value")
      .eq("key", "security_contact_email")
      .maybeSingle();

    const configuredEmail =
      typeof data?.value === "string" && data.value.trim().length > 0
        ? data.value.trim()
        : null;

    const recipients = new Set<string>();
    if (configuredEmail) recipients.add(configuredEmail);
    for (const email of params.extraEmails ?? []) {
      if (email && email.trim().length > 0) {
        recipients.add(email.trim());
      }
    }

    await Promise.all(
      [...recipients].map((email) =>
        dispatchExternalNotification({
          email,
          subject: `[TurfBD Security Alert] ${params.subject}`,
          body: params.body,
        }),
      ),
    );
  } catch (error) {
    console.error("[SECURITY_ALERT_DISPATCH_FAILED]", {
      subject: params.subject,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function getAdminSecurityDashboardData(): Promise<AdminSecurityDashboardData> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const [settingsRes, usersRes, requestsRes] = await Promise.all([
    adminClient
      .from("platform_settings")
      .select("key, value")
      .in("key", ["admin_bootstrap_completed", "security_contact_email"]),
    adminClient
      .from("users")
      .select("id, email, full_name, role, status, created_at")
      .order("created_at", { ascending: true })
      .limit(200),
    adminClient
      .from("admin_approval_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (settingsRes.error) throw mapPostgresError(settingsRes.error);
  if (usersRes.error) throw mapPostgresError(usersRes.error);
  if (requestsRes.error) throw mapPostgresError(requestsRes.error);

  const settingsMap = new Map(
    (settingsRes.data ?? []).map((row) => [row.key, row.value]),
  );
  const bootstrapLocked = settingsMap.get("admin_bootstrap_completed") === true;
  const securityContactEmail =
    typeof settingsMap.get("security_contact_email") === "string"
      ? String(settingsMap.get("security_contact_email"))
      : "";

  const users = usersRes.data ?? [];
  const emailById = new Map(users.map((u) => [u.id, u.email]));

  const admins = users
    .filter((u) => u.role === "admin")
    .map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      status: u.status,
      createdAt: u.created_at,
    }));

  const promotableUsers = users
    .filter((u) => u.role !== "admin" && u.status === "active")
    .map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      role: u.role,
    }));

  const approvalRequests: AdminApprovalRequestItem[] = (
    requestsRes.data ?? []
  ).map((req) => ({
    id: req.id,
    actionType: req.action_type,
    targetUserId: req.target_user_id,
    targetEmail: req.target_user_id
      ? (emailById.get(req.target_user_id) ?? null)
      : null,
    payload:
      req.payload && typeof req.payload === "object" && !Array.isArray(req.payload)
        ? (req.payload as Record<string, unknown>)
        : {},
    reason: req.reason,
    status: req.status as AdminApprovalRequestItem["status"],
    requestedBy: req.requested_by,
    requestedByEmail: emailById.get(req.requested_by) ?? req.requested_by,
    approvedBy: req.approved_by,
    approvedByEmail: req.approved_by
      ? (emailById.get(req.approved_by) ?? req.approved_by)
      : null,
    reviewedAt: req.reviewed_at,
    reviewNotes: req.review_notes,
    expiresAt: req.expires_at,
    executedAt: req.executed_at,
    createdAt: req.created_at,
  }));

  return {
    bootstrapLocked,
    securityContactEmail,
    activeAdminCount: admins.filter((a) => a.status === "active").length,
    admins,
    promotableUsers,
    approvalRequests,
  };
}

export async function createAdminApprovalRequest(
  input: CreateAdminApprovalInput,
) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_create_admin_approval_request",
    {
      p_actor_id: admin.id,
      p_action_type: input.actionType,
      p_target_user_id: (input.targetUserId ?? null) as unknown as string,
      p_payload: (input.payload ?? {}) as Json,
      p_reason: input.reason,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new ValidationError("Governance request did not return a record.");
  }

  if (row.auto_executed) {
    await notifySecurityContact({
      subject: `Co-Administrator Added (${row.target_email ?? input.targetUserId})`,
      body: `Administrator ${admin.email} added co-administrator ${row.target_email ?? input.targetUserId} to establish two-person governance. Justification: ${input.reason}`,
      extraEmails: row.target_email ? [row.target_email] : [],
      metadata: {
        requestId: row.request_id,
        actorEmail: admin.email,
        actionType: input.actionType,
      },
    });
  } else {
    await notifySecurityContact({
      subject: `Two-Person Admin Approval Requested (${input.actionType})`,
      body: `Administrator ${admin.email} requested "${input.actionType}" (target: ${row.target_email ?? "platform policy"}). A second distinct administrator must approve or reject this request in /admin/security. Justification: ${input.reason}`,
      metadata: {
        requestId: row.request_id,
        actorEmail: admin.email,
        actionType: input.actionType,
      },
    });
  }

  return {
    requestId: row.request_id,
    status: row.status,
    autoExecuted: row.auto_executed,
    targetEmail: row.target_email,
  };
}

export async function decideAdminApprovalRequest(
  input: DecideAdminApprovalInput,
) {
  const approver = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_decide_admin_approval_request",
    {
      p_approver_id: approver.id,
      p_request_id: input.requestId,
      p_decision: input.decision,
      p_notes: input.notes ?? undefined,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new ValidationError("Approval decision returned no record.");
  }

  // Synchronize Supabase Auth ban status when a two-person admin suspension or reactivation executes
  if (
    row.status === "approved" &&
    row.target_user_id &&
    (row.action_type === "suspend_admin" || row.action_type === "reactivate_admin")
  ) {
    const isSuspending = row.action_type === "suspend_admin";
    await adminClient.auth.admin.updateUserById(row.target_user_id, {
      ban_duration: isSuspending ? "876000h" : "none",
    });
  }

  if (row.status === "approved") {
    await notifySecurityContact({
      subject: `Administrator Governance Action Executed (${row.action_type})`,
      body: `Two-person approved action "${row.action_type}" was approved and executed by ${approver.email} (target: ${row.target_email ?? "platform policy"}). Notes: ${input.notes ?? "Approved"}.`,
      extraEmails: row.target_email ? [row.target_email] : [],
      metadata: {
        requestId: row.request_id,
        approverEmail: approver.email,
        actionType: row.action_type,
        targetEmail: row.target_email,
      },
    });
  }

  return {
    requestId: row.request_id,
    actionType: row.action_type,
    status: row.status,
    targetUserId: row.target_user_id,
    targetEmail: row.target_email,
  };
}

export async function updateSecurityContactEmail(
  input: UpdateSecurityContactInput,
) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data: beforeRow } = await adminClient
    .from("platform_settings")
    .select("value")
    .eq("key", "security_contact_email")
    .maybeSingle();

  const previousEmail =
    typeof beforeRow?.value === "string" ? beforeRow.value : "";

  // When >= 2 active admins exist, route security contact changes through two-person approval
  const { count: activeAdmins } = await adminClient
    .from("users")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .eq("status", "active");

  if ((activeAdmins ?? 0) >= 2) {
    const pending = await createAdminApprovalRequest({
      actionType: "update_security_policy",
      targetUserId: null,
      payload: {
        key: "security_contact_email",
        value: input.email.toLowerCase(),
      },
      reason: input.reason,
    });
    return {
      updated: false,
      pendingApproval: true,
      requestId: pending.requestId,
    };
  }

  const normalized = input.email.toLowerCase();
  const { error } = await adminClient.from("platform_settings").upsert(
    {
      key: "security_contact_email",
      value: normalized,
      description:
        "Security contact email notified whenever any administrator role or privilege changes",
      updated_by: admin.id,
    },
    { onConflict: "key" },
  );

  if (error) throw mapPostgresError(error);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "security.contact_updated",
    entityType: "platform_settings",
    beforeState: { security_contact_email: previousEmail },
    afterState: { security_contact_email: normalized },
    reason: input.reason,
  });

  await notifySecurityContact({
    subject: "Security Contact Email Updated",
    body: `Administrator ${admin.email} updated the platform security contact email from "${previousEmail || "unset"}" to "${normalized}". Reason: ${input.reason}`,
    extraEmails: [previousEmail, normalized].filter(Boolean),
  });

  return {
    updated: true,
    pendingApproval: false,
    securityContactEmail: normalized,
  };
}
