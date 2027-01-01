"use client";

import {
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { AdminSecurityDashboardData } from "@/services/admin-security.service";
import type { AdminSecurityState } from "@/services/auth-context.service";

interface AdminSecurityClientProps {
  currentAdminId: string;
  security: AdminSecurityState;
  data: AdminSecurityDashboardData;
}

const ACTION_LABELS: Record<string, string> = {
  promote_admin: "Promote to Administrator",
  demote_admin: "Demote Administrator",
  suspend_admin: "Suspend Administrator",
  reactivate_admin: "Reactivate Administrator",
  update_security_policy: "Update Security Policy",
  update_commission_policy: "Update Commission Policy",
};

export function AdminSecurityClient({
  currentAdminId,
  security,
  data,
}: AdminSecurityClientProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Security contact form
  const [contactEmail, setContactEmail] = useState(data.securityContactEmail);
  const [contactReason, setContactReason] = useState("");

  // Governance approval request form
  const [actionType, setActionType] = useState<
    "promote_admin" | "demote_admin" | "suspend_admin" | "reactivate_admin"
  >("promote_admin");
  const [targetUserId, setTargetUserId] = useState("");
  const [demoteRole, setDemoteRole] = useState<"customer" | "owner">("customer");
  const [reason, setReason] = useState("");

  // Review notes per pending request
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  async function handleUpdateContact(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/security/contact", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: contactEmail, reason: contactReason }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload?.error?.message ?? "Failed to update security contact.");
        return;
      }
      setContactReason("");
      setSuccess(
        payload.data?.pendingApproval
          ? "Security contact change queued for two-person approval by a second administrator."
          : "Security contact email updated and alert dispatched.",
      );
      router.refresh();
    } catch {
      setError("Network error updating security contact.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/security/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionType,
          targetUserId: targetUserId || null,
          payload: actionType === "demote_admin" ? { newRole: demoteRole } : {},
          reason,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload?.error?.message ?? "Failed to submit governance request.");
        return;
      }
      setReason("");
      setTargetUserId("");
      setSuccess(
        payload.data?.autoExecuted
          ? "Co-administrator added and security contact notified. Two-person approval is now active for all future admin privilege changes."
          : "Governance approval request created. A second distinct administrator must review and approve it.",
      );
      router.refresh();
    } catch {
      setError("Network error creating governance request.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecision(
    requestId: string,
    decision: "approve" | "reject" | "cancel",
  ) {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/security/approvals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          decision,
          notes: reviewNotes[requestId]?.trim() || undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload?.error?.message ?? "Failed to process approval decision.");
        return;
      }
      setSuccess(
        decision === "approve"
          ? "Request approved and executed with immutable audit log and security alert."
          : decision === "reject"
            ? "Request rejected and logged."
            : "Pending request cancelled.",
      );
      router.refresh();
    } catch {
      setError("Network error submitting approval decision.");
    } finally {
      setBusy(false);
    }
  }

  const selectableTargets =
    actionType === "promote_admin"
      ? data.promotableUsers
      : actionType === "reactivate_admin"
        ? data.admins.filter((a) => a.status === "suspended")
        : data.admins.filter(
            (a) => a.status === "active" && a.id !== currentAdminId,
          );

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-6">
        <div>
          <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase">
            <span className="h-[3px] w-4 -skew-x-20 bg-accent" />
            Administrator Takeover Protection
          </p>
          <h1 className="mt-1 font-display text-3xl font-black italic uppercase tracking-tight text-ink">
            Security, MFA &amp; Two-Person Approvals
          </h1>
          <p className="mt-1 text-sm text-muted">
            Enforces mandatory TOTP MFA (AAL2), {security.recentAuthMaxAgeMinutes}-minute
            step-up authentication, one-time SQL bootstrap locking, last-admin
            protection, and two-person privilege governance.
          </p>
        </div>

        <Link
          href="/admin/mfa?mode=reauth&next=/admin/security"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-lime/50 bg-lime/12 px-4 text-xs font-extrabold text-lime transition-colors hover:bg-lime hover:text-paper"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Re-Verify MFA Now
        </Link>
      </section>

      {error ? (
        <Alert variant="error" title="Governance Action Blocked">
          {error}
        </Alert>
      ) : null}

      {success ? (
        <Alert variant="success" title="Governance Action Recorded">
          {success}
        </Alert>
      ) : null}

      {/* Security Posture Summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
            <span>Session MFA</span>
            <ShieldCheck className="h-4 w-4 text-lime" />
          </div>
          <p className="mt-2 font-display text-2xl font-black text-ink">
            {security.aal === "aal2" ? "AAL2 Verified" : "AAL1 (Unverified)"}
          </p>
          <p className="mt-1 text-xs text-muted">
            Mandatory for all admin portals &amp; APIs
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
            <span>Step-Up Window</span>
            <Clock className="h-4 w-4 text-accent" />
          </div>
          <p className="mt-2 font-display text-2xl font-black text-ink">
            {security.recentAuthFresh ? "Fresh" : "Re-Auth Needed"}
          </p>
          <p className="mt-1 text-xs text-muted">
            {security.recentAuthFresh
              ? `Valid within ${security.recentAuthMaxAgeMinutes} min window`
              : "Re-verify MFA before high-risk changes"}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
            <span>SQL Bootstrap Lock</span>
            <Lock className="h-4 w-4 text-lime" />
          </div>
          <p className="mt-2 font-display text-2xl font-black text-ink">
            {data.bootstrapLocked ? "Locked" : "Pending"}
          </p>
          <p className="mt-1 text-xs text-muted">
            Direct SQL admin promotion blocked
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
            <span>Active Admins</span>
            <ShieldAlert className="h-4 w-4 text-amber-300" />
          </div>
          <p className="mt-2 font-display text-2xl font-black text-ink">
            {data.activeAdminCount}
          </p>
          <p className="mt-1 text-xs text-muted">
            {data.activeAdminCount >= 2
              ? "Two-person approval enforced"
              : "Add a 2nd co-admin for dual control"}
          </p>
        </div>
      </section>

      {/* Active Administrators + Security Contact */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
          <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
            Platform Administrators
          </h2>
          <p className="text-xs text-muted">
            Database trigger blocks removing, demoting, or suspending the last
            active administrator.
          </p>
          <ul className="divide-y divide-line">
            {data.admins.map((admin) => (
              <li
                key={admin.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <div>
                  <p className="font-bold text-ink">
                    {admin.fullName}{" "}
                    {admin.id === currentAdminId ? (
                      <span className="text-xs font-normal text-accent">
                        (You)
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted">{admin.email}</p>
                </div>
                <Badge
                  variant={admin.status === "active" ? "success" : "danger"}
                >
                  {admin.status}
                </Badge>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Security Contact Alerting
            </h2>
          </div>
          <p className="text-xs text-muted">
            Automatically alerted whenever any administrator role or status
            changes or a two-person approval request is submitted.
          </p>

          <form
            onSubmit={(e) => void handleUpdateContact(e)}
            className="space-y-3"
          >
            <div>
              <label
                htmlFor="security-contact-email"
                className="block text-xs font-bold uppercase tracking-wider text-muted"
              >
                Security Contact Email
              </label>
              <input
                id="security-contact-email"
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="security-contact-reason"
                className="block text-xs font-bold uppercase tracking-wider text-muted"
              >
                Audit Justification (min 10 chars)
              </label>
              <input
                id="security-contact-reason"
                type="text"
                required
                minLength={10}
                placeholder="e.g. Routing admin security alerts to SOC mailbox"
                value={contactReason}
                onChange={(e) => setContactReason(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink placeholder:text-control focus:border-accent focus:outline-none"
              />
            </div>
            <Button type="submit" disabled={busy}>
              {data.activeAdminCount >= 2
                ? "Request Security Contact Change"
                : "Save Security Contact"}
            </Button>
          </form>
        </section>
      </div>

      {/* Create High-Risk Governance Request */}
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-lime" aria-hidden="true" />
          <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
            Request Administrator Privilege Change
          </h2>
        </div>
        <p className="text-xs text-muted">
          Requires verified MFA + recent step-up authentication. Once 2+ active
          administrators exist, every privilege change requires a second
          distinct administrator to approve before execution.
        </p>

        <form
          onSubmit={(e) => void handleCreateRequest(e)}
          className="grid gap-4 md:grid-cols-2"
        >
          <div>
            <label
              htmlFor="gov-action-type"
              className="block text-xs font-bold uppercase tracking-wider text-muted"
            >
              Governance Action
            </label>
            <select
              id="gov-action-type"
              value={actionType}
              onChange={(e) => {
                setActionType(
                  e.target.value as
                    | "promote_admin"
                    | "demote_admin"
                    | "suspend_admin"
                    | "reactivate_admin",
                );
                setTargetUserId("");
              }}
              className="mt-1 min-h-10 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="promote_admin">Promote User to Administrator</option>
              <option value="demote_admin">Demote Administrator</option>
              <option value="suspend_admin">Suspend Administrator</option>
              <option value="reactivate_admin">Reactivate Suspended Admin</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="gov-target-user"
              className="block text-xs font-bold uppercase tracking-wider text-muted"
            >
              Target Account
            </label>
            <select
              id="gov-target-user"
              required
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="">Select account...</option>
              {selectableTargets.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} — {u.email}
                </option>
              ))}
            </select>
          </div>

          {actionType === "demote_admin" ? (
            <div>
              <label
                htmlFor="gov-demote-role"
                className="block text-xs font-bold uppercase tracking-wider text-muted"
              >
                New Role After Demotion
              </label>
              <select
                id="gov-demote-role"
                value={demoteRole}
                onChange={(e) =>
                  setDemoteRole(e.target.value as "customer" | "owner")
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="customer">Customer</option>
                <option value="owner">Owner</option>
              </select>
            </div>
          ) : null}

          <div className="md:col-span-2">
            <label
              htmlFor="gov-reason"
              className="block text-xs font-bold uppercase tracking-wider text-muted"
            >
              Security Justification (min 10 characters)
            </label>
            <input
              id="gov-reason"
              type="text"
              required
              minLength={10}
              placeholder="Explain why this privilege change is required..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink placeholder:text-control focus:border-accent focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <Button type="submit" disabled={busy || !targetUserId}>
              {actionType === "promote_admin" && data.activeAdminCount === 1
                ? "Bootstrap Second Co-Administrator"
                : "Submit for Two-Person Approval"}
            </Button>
          </div>
        </form>
      </section>

      {/* Two-Person Approval Queue */}
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
        <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
          Two-Person Approval Queue ({data.approvalRequests.length})
        </h2>

        {data.approvalRequests.length === 0 ? (
          <p className="text-sm text-muted">
            No administrator governance approval requests recorded yet.
          </p>
        ) : (
          <div className="space-y-3">
            {data.approvalRequests.map((req) => {
              const isRequester = req.requestedBy === currentAdminId;
              const isPending = req.status === "pending";

              return (
                <article
                  key={req.id}
                  className="space-y-3 rounded-xl border border-line bg-paper p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            req.status === "approved"
                              ? "success"
                              : req.status === "rejected" ||
                                  req.status === "expired"
                                ? "danger"
                                : req.status === "pending"
                                  ? "warning"
                                  : "neutral"
                          }
                        >
                          {req.status}
                        </Badge>
                        <span className="text-sm font-bold text-ink">
                          {ACTION_LABELS[req.actionType] ?? req.actionType}
                        </span>
                        {req.targetEmail ? (
                          <span className="font-mono text-xs text-accent">
                            {req.targetEmail}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-ink/90">{req.reason}</p>
                      <p className="text-xs text-muted">
                        Requested by <strong>{req.requestedByEmail}</strong> ·{" "}
                        {formatDhakaDateTime(req.createdAt)}
                        {req.approvedByEmail
                          ? ` · Reviewed by ${req.approvedByEmail}`
                          : ""}
                      </p>
                      {req.reviewNotes ? (
                        <p className="text-xs text-muted">
                          Review note: {req.reviewNotes}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {isPending ? (
                    <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
                      <input
                        type="text"
                        placeholder={
                          isRequester
                            ? "Optional cancellation note..."
                            : "Review note (required to reject)..."
                        }
                        value={reviewNotes[req.id] ?? ""}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        className="min-h-9 flex-1 rounded-lg border border-control bg-surface px-3 text-xs text-ink placeholder:text-control focus:border-accent focus:outline-none"
                      />

                      {isRequester ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void handleDecision(req.id, "cancel")}
                        >
                          Cancel Own Request
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void handleDecision(req.id, "approve")
                            }
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Approve &amp; Execute
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() => void handleDecision(req.id, "reject")}
                          >
                            <XCircle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
