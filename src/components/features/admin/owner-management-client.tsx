"use client";

import {
  CheckCircle2,
  Edit3,
  Loader2,
  ShieldAlert,
  UserPlus,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminOwnerListItem } from "@/services/admin-owners.service";

interface OwnerManagementClientProps {
  owners: AdminOwnerListItem[];
}

export function OwnerManagementClient({ owners }: OwnerManagementClientProps) {
  const router = useRouter();
  const [showInvite, setShowInvite] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Invite form state
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBusiness, setInviteBusiness] = useState("");
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteCity, setInviteCity] = useState("Dhaka");
  const [inviteLoading, setInviteLoading] = useState(false);

  // Edit profile modal-less inline editor state
  const [editingOwner, setEditingOwner] = useState<AdminOwnerListItem | null>(
    null,
  );
  const [editBusinessName, setEditBusinessName] = useState("");
  const [editBusinessPhone, setEditBusinessPhone] = useState("");
  const [editCity, setEditCity] = useState("Dhaka");
  const [editTradeLicense, setEditTradeLicense] = useState("");
  const [editNid, setEditNid] = useState("");
  const [editBkash, setEditBkash] = useState("");
  const [editNagad, setEditNagad] = useState("");
  const [editBankDetails, setEditBankDetails] = useState("");
  const [editCommission, setEditCommission] = useState("");
  const [editEffDate, setEditEffDate] = useState("");

  function startEdit(owner: AdminOwnerListItem) {
    setEditingOwner(owner);
    setEditBusinessName(owner.businessName);
    setEditBusinessPhone(owner.businessPhone);
    setEditCity(owner.city);
    setEditTradeLicense(owner.tradeLicenseNumber ?? "");
    setEditNid(owner.nidNumber ?? "");
    setEditBkash(owner.payoutBkashNumber ?? "");
    setEditNagad(owner.payoutNagadNumber ?? "");
    setEditBankDetails(owner.payoutBankDetails ?? "");
    setEditCommission(
      owner.customCommissionRate !== null
        ? String(owner.customCommissionRate)
        : "",
    );
    setEditEffDate(owner.customCommissionEffectiveFrom ?? "");
    setFeedback(null);
  }

  async function handleInviteSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setInviteLoading(true);
    try {
      const res = await fetch("/api/admin/owners/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: inviteName,
          email: inviteEmail,
          businessName: inviteBusiness,
          businessPhone: invitePhone,
          city: inviteCity,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to invite owner.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Owner invitation sent to ${payload.data.email}.`,
      });
      setInviteName("");
      setInviteEmail("");
      setInviteBusiness("");
      setInvitePhone("");
      setShowInvite(false);
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error sending invitation." });
    } finally {
      setInviteLoading(false);
    }
  }

  async function handleVerify(ownerId: string, decision: "verified" | "rejected") {
    let notes: string | undefined;
    if (decision === "rejected") {
      const input = window.prompt(
        "Enter rejection reason (minimum 5 characters):",
      );
      if (!input || input.trim().length < 5) return;
      notes = input.trim();
    }

    setBusyId(ownerId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/owners/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId, decision, notes }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to update verification.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Owner verification marked as ${decision}.`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSuspendToggle(owner: AdminOwnerListItem) {
    const action =
      owner.accountStatus === "suspended" ? "reactivate" : "suspend";
    let reason: string | undefined;
    if (action === "suspend") {
      const input = window.prompt(
        `Enter reason for suspending ${owner.businessName} (min 5 chars):`,
      );
      if (!input || input.trim().length < 5) return;
      reason = input.trim();
    }

    setBusyId(owner.userId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/users/suspend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: owner.userId, action, reason }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to update account status.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Owner account ${owner.email} is now ${payload.data.status}.`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingOwner) return;

    setBusyId(editingOwner.userId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/owners", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: editingOwner.userId,
          businessName: editBusinessName,
          businessPhone: editBusinessPhone,
          city: editCity,
          tradeLicenseNumber: editTradeLicense || null,
          nidNumber: editNid || null,
          payoutBkashNumber: editBkash || "",
          payoutNagadNumber: editNagad || "",
          payoutBankDetails: editBankDetails || "",
          customCommissionRate: editCommission === "" ? null : editCommission,
          customCommissionEffectiveFrom: editEffDate || "",
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to update owner profile.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Updated profile for ${editBusinessName}.`,
      });
      setEditingOwner(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">
            Turf Owner Management ({owners.length})
          </h1>
          <p className="text-sm text-muted">
            Invite turf owners securely, verify business details, set custom
            commission rates, and manage account status.
          </p>
        </div>
        <Button onClick={() => setShowInvite((v) => !v)}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          {showInvite ? "Close Invite Form" : "Invite New Owner"}
        </Button>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {showInvite ? (
        <section className="rounded-xl border border-lime/35 bg-surface p-6 shadow-xs">
          <h2 className="text-base font-semibold text-ink">
            Invite a Turf Owner
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Sends an email invitation link to set their password and creates
            their pending owner profile.
          </p>
          <form
            onSubmit={handleInviteSubmit}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <Input
              name="inviteName"
              label="Owner full name"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
            />
            <Input
              name="inviteEmail"
              type="email"
              label="Owner email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <Input
              name="inviteBusiness"
              label="Business / Arena name"
              required
              value={inviteBusiness}
              onChange={(e) => setInviteBusiness(e.target.value)}
            />
            <Input
              name="invitePhone"
              label="Business mobile (BD)"
              placeholder="017XXXXXXXX"
              required
              value={invitePhone}
              onChange={(e) => setInvitePhone(e.target.value)}
            />
            <Input
              name="inviteCity"
              label="City"
              required
              value={inviteCity}
              onChange={(e) => setInviteCity(e.target.value)}
            />
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={inviteLoading}
                className="w-full h-[42px]"
              >
                {inviteLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                Send Invitation
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {editingOwner ? (
        <section className="rounded-xl border border-accent/35 bg-surface p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">
              Edit Owner Profile: {editingOwner.businessName}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditingOwner(null)}
            >
              Cancel
            </Button>
          </div>
          <form
            onSubmit={handleSaveEdit}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <Input
              name="editBusinessName"
              label="Business name"
              required
              value={editBusinessName}
              onChange={(e) => setEditBusinessName(e.target.value)}
            />
            <Input
              name="editBusinessPhone"
              label="Business mobile (BD)"
              required
              value={editBusinessPhone}
              onChange={(e) => setEditBusinessPhone(e.target.value)}
            />
            <Input
              name="editCity"
              label="City"
              required
              value={editCity}
              onChange={(e) => setEditCity(e.target.value)}
            />
            <Input
              name="editTradeLicense"
              label="Trade license no."
              value={editTradeLicense}
              onChange={(e) => setEditTradeLicense(e.target.value)}
            />
            <Input
              name="editNid"
              label="NID number"
              value={editNid}
              onChange={(e) => setEditNid(e.target.value)}
            />
            <Input
              name="editBkash"
              label="bKash payout number"
              placeholder="01XXXXXXXXX"
              value={editBkash}
              onChange={(e) => setEditBkash(e.target.value)}
            />
            <Input
              name="editNagad"
              label="Nagad payout number"
              placeholder="01XXXXXXXXX"
              value={editNagad}
              onChange={(e) => setEditNagad(e.target.value)}
            />
            <Input
              name="editBankDetails"
              label="Bank transfer details"
              placeholder="e.g. BRAC Bank · A/C 150120... · Account Name"
              value={editBankDetails}
              onChange={(e) => setEditBankDetails(e.target.value)}
            />
            <Input
              name="editCommission"
              type="number"
              step="0.5"
              min="0"
              max="100"
              label="Custom commission % (blank = global)"
              value={editCommission}
              onChange={(e) => setEditCommission(e.target.value)}
            />
            <Input
              name="editEffDate"
              type="date"
              label="Commission effective date"
              value={editEffDate}
              onChange={(e) => setEditEffDate(e.target.value)}
            />
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditingOwner(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busyId === editingOwner.userId}>
                Save Owner Profile
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {owners.length === 0 ? (
        <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center text-sm text-muted">
          No turf owners have been onboarded yet. Click{" "}
          <strong>Invite New Owner</strong> above to create your first partner
          account.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="bg-paper text-xs font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">Owner &amp; Business</th>
                <th className="px-4 py-3">City / Contact</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Turfs &amp; Rate</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {owners.map((owner) => {
                const isBusy = busyId === owner.userId;
                return (
                  <tr key={owner.userId} className="hover:bg-paper/75">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-ink">
                        {owner.businessName}
                      </p>
                      <p className="text-xs text-muted">
                        {owner.fullName} · {owner.email}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted">
                      <p className="font-medium">{owner.city}</p>
                      <p className="text-muted">{owner.businessPhone}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge
                        variant={
                          owner.verificationStatus === "verified"
                            ? "success"
                            : owner.verificationStatus === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {owner.verificationStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge
                        variant={
                          owner.accountStatus === "active" ? "success" : "danger"
                        }
                      >
                        {owner.accountStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted">
                      <p>{owner.turfCount} assigned</p>
                      <p className="text-muted">
                        Rate:{" "}
                        {owner.customCommissionRate !== null
                          ? `${owner.customCommissionRate}%`
                          : "Global default"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {owner.verificationStatus !== "verified" ? (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleVerify(owner.userId, "verified")}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Verify
                          </Button>
                        ) : null}
                        {owner.verificationStatus === "pending" ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={() => handleVerify(owner.userId, "rejected")}
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Reject
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => startEdit(owner)}
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant={
                            owner.accountStatus === "suspended"
                              ? "secondary"
                              : "danger"
                          }
                          disabled={isBusy}
                          onClick={() => handleSuspendToggle(owner)}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          {owner.accountStatus === "suspended"
                            ? "Reactivate"
                            : "Suspend"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
