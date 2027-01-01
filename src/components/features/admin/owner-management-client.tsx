"use client";

import {
  CheckCircle2,
  Edit3,
  FileCheck2,
  Loader2,
  ShieldAlert,
  Upload,
  UserPlus,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OwnerVerificationDocType } from "@/lib/validators/admin";
import type { AdminOwnerListItem } from "@/services/admin-owners.service";

const DOC_TYPE_LABELS: Record<OwnerVerificationDocType, string> = {
  nid_front: "National ID (Front)",
  nid_back: "National ID (Back)",
  trade_license: "Trade License",
  venue_ownership_or_lease: "Facility Ownership / Lease",
  payout_account_proof: "Bank / bKash / Nagad Ownership Proof",
  signed_agreement: "Signed Owner-Platform Agreement",
};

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
  const [editBusinessAddress, setEditBusinessAddress] = useState("");
  const [editCity, setEditCity] = useState("Dhaka");
  const [editTradeLicense, setEditTradeLicense] = useState("");
  const [editNid, setEditNid] = useState("");
  const [editBkash, setEditBkash] = useState("");
  const [editNagad, setEditNagad] = useState("");
  const [editBankDetails, setEditBankDetails] = useState("");
  const [editCommission, setEditCommission] = useState("");
  const [editEffDate, setEditEffDate] = useState("");

  // KYC / KYB Verification Checklist panel state (derived from live owners prop so uploaded docs refresh immediately)
  const [verifyingOwnerId, setVerifyingOwnerId] = useState<string | null>(null);
  const verifyingOwner =
    owners.find((o) => o.userId === verifyingOwnerId) ?? null;
  const [kycNid, setKycNid] = useState(false);
  const [kycPhone, setKycPhone] = useState(false);
  const [kycBusinessDoc, setKycBusinessDoc] = useState(false);
  const [kycVenue, setKycVenue] = useState(false);
  const [kycVenueMethod, setKycVenueMethod] = useState<
    "site_visit" | "live_video" | "geo_tagged_docs"
  >("site_visit");
  const [kycPayout, setKycPayout] = useState(false);
  const [kycAgreement, setKycAgreement] = useState(false);
  const [kycNotes, setKycNotes] = useState("");
  const [docType, setDocType] = useState<OwnerVerificationDocType>("nid_front");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  function startKycReview(owner: AdminOwnerListItem) {
    setVerifyingOwnerId(owner.userId);
    setEditingOwner(null);
    setKycNid(owner.nidVerified);
    setKycPhone(owner.phoneVerified);
    setKycBusinessDoc(owner.businessDocVerified);
    setKycVenue(owner.venuePhysicallyVerified);
    setKycVenueMethod(owner.venueVerificationMethod ?? "site_visit");
    setKycPayout(owner.payoutAccountVerified);
    setKycAgreement(owner.agreementSigned);
    setKycNotes(owner.verificationNotes ?? "");
    setFeedback(null);
  }

  function startEdit(owner: AdminOwnerListItem) {
    setEditingOwner(owner);
    setVerifyingOwnerId(null);
    setEditBusinessName(owner.businessName);
    setEditBusinessPhone(owner.businessPhone);
    setEditBusinessAddress(owner.businessAddress ?? "");
    setEditCity(owner.city);
    setEditTradeLicense(owner.tradeLicenseNumber ?? "");
    setEditNid(owner.nidMasked ?? "");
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

  async function handleSubmitKycDecision(
    ownerId: string,
    decision: "verified" | "rejected",
  ) {
    const cleanNotes = kycNotes.trim();
    if (decision === "rejected" && cleanNotes.length < 5) {
      setFeedback({
        type: "error",
        text: "Enter a rejection reason of at least 5 characters.",
      });
      return;
    }

    setBusyId(ownerId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/owners/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId,
          decision,
          notes: cleanNotes || undefined,
          nidVerified: kycNid,
          phoneVerified: kycPhone,
          businessDocVerified: kycBusinessDoc,
          venuePhysicallyVerified: kycVenue,
          venueVerificationMethod: kycVenueMethod,
          payoutAccountVerified: kycPayout,
          agreementSigned: kycAgreement,
          agreementVersion: "2026-v1",
        }),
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
        text: `Owner KYC/KYB verification marked as ${decision}.`,
      });
      setVerifyingOwnerId(null);
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while saving KYC verification decision.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleUploadKycDoc(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!verifyingOwner || !docFile) return;

    setUploadingDoc(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("ownerId", verifyingOwner.userId);
      formData.append("documentType", docType);
      formData.append("file", docFile);

      const res = await fetch("/api/admin/owners/documents", {
        method: "POST",
        body: formData,
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Document upload failed.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Private KYC document (${DOC_TYPE_LABELS[docType]}) uploaded securely.`,
      });
      setDocFile(null);
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error uploading document." });
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleOpenPrivateDoc(documentId: string) {
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/owners/documents?documentId=${encodeURIComponent(documentId)}`,
      );
      const payload = await res.json();
      if (!res.ok || !payload?.data?.signedUrl) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to open private document.",
        });
        return;
      }
      window.open(payload.data.signedUrl, "_blank", "noopener,noreferrer");
    } catch {
      setFeedback({ type: "error", text: "Network error opening document." });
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
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating account status.",
      });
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
          businessAddress: editBusinessAddress.trim() || null,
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
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating owner profile.",
      });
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

      {verifyingOwner ? (
        <section className="rounded-xl border border-lime/40 bg-surface p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">
                Owner KYC/KYB Verification &amp; Private Document Vault:{" "}
                {verifyingOwner.businessName}
              </h2>
              <p className="text-xs text-muted">
                All 6 checks must pass before this owner&apos;s turfs can be
                approved or published publicly. Private identity documents are
                never exposed publicly and open via 120-second audited links.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setVerifyingOwnerId(null)}
            >
              Close
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <label className="flex items-start gap-2 rounded-lg border border-line bg-paper p-3">
              <input
                type="checkbox"
                checked={kycNid}
                onChange={(e) => setKycNid(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-control"
              />
              <span>
                <strong className="block text-ink">1. National ID (NID)</strong>
                <span className="text-muted">
                  On file: {verifyingOwner.nidMasked ?? "Not entered"}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2 rounded-lg border border-line bg-paper p-3">
              <input
                type="checkbox"
                checked={kycPhone}
                onChange={(e) => setKycPhone(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-control"
              />
              <span>
                <strong className="block text-ink">2. Phone Verified</strong>
                <span className="text-muted">
                  {verifyingOwner.businessPhone}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2 rounded-lg border border-line bg-paper p-3">
              <input
                type="checkbox"
                checked={kycBusinessDoc}
                onChange={(e) => setKycBusinessDoc(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-control"
              />
              <span>
                <strong className="block text-ink">
                  3. Business / Lease Ownership
                </strong>
                <span className="text-muted">
                  License: {verifyingOwner.tradeLicenseNumber ?? "Verify doc"}
                </span>
              </span>
            </label>

            <div className="rounded-lg border border-line bg-paper p-3 space-y-2">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={kycVenue}
                  onChange={(e) => setKycVenue(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-control"
                />
                <span>
                  <strong className="block text-ink">
                    4. Physical Venue Verified
                  </strong>
                  <span className="text-muted">{verifyingOwner.city}</span>
                </span>
              </label>
              <select
                aria-label="Physical venue verification method"
                value={kycVenueMethod}
                onChange={(e) =>
                  setKycVenueMethod(
                    e.target.value as
                      | "site_visit"
                      | "live_video"
                      | "geo_tagged_docs",
                  )
                }
                className="w-full rounded border border-control bg-surface px-2 py-1 text-xs text-ink"
              >
                <option value="site_visit">Physical Site Visit</option>
                <option value="live_video">Live Video Walkthrough</option>
                <option value="geo_tagged_docs">
                  Geo-Tagged Venue Photos &amp; Utility Bill
                </option>
              </select>
            </div>

            <label className="flex items-start gap-2 rounded-lg border border-line bg-paper p-3">
              <input
                type="checkbox"
                checked={kycPayout}
                onChange={(e) => setKycPayout(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-control"
              />
              <span>
                <strong className="block text-ink">
                  5. Bank / MFS Account Ownership
                </strong>
                <span className="text-muted">
                  bKash: {verifyingOwner.payoutBkashNumber ?? "—"} · Nagad:{" "}
                  {verifyingOwner.payoutNagadNumber ?? "—"}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2 rounded-lg border border-line bg-paper p-3">
              <input
                type="checkbox"
                checked={kycAgreement}
                onChange={(e) => setKycAgreement(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-control"
              />
              <span>
                <strong className="block text-ink">
                  6. Signed Owner Agreement
                </strong>
                <span className="text-muted">
                  {verifyingOwner.agreementVersion
                    ? `Version ${verifyingOwner.agreementVersion}`
                    : "Commission & anti-bypass terms"}
                </span>
              </span>
            </label>
          </div>

          <div className="rounded-lg border border-line bg-paper p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Private KYC/KYB Documents ({verifyingOwner.verificationDocuments.length})
            </h3>
            {verifyingOwner.verificationDocuments.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {verifyingOwner.verificationDocuments.map((doc) => (
                  <Button
                    key={doc.id}
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => handleOpenPrivateDoc(doc.id)}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {DOC_TYPE_LABELS[doc.documentType]} (120s link)
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted">
                No private verification files uploaded yet.
              </p>
            )}

            <form
              onSubmit={handleUploadKycDoc}
              className="flex flex-wrap items-end gap-2 pt-2 border-t border-line"
            >
              <select
                aria-label="Document type"
                value={docType}
                onChange={(e) =>
                  setDocType(e.target.value as OwnerVerificationDocType)
                }
                className="rounded-lg border border-control bg-surface px-2.5 py-2 text-xs text-ink"
              >
                {(
                  Object.entries(DOC_TYPE_LABELS) as [
                    OwnerVerificationDocType,
                    string,
                  ][]
                ).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                className="text-xs text-muted"
              />
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                disabled={uploadingDoc || !docFile}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {uploadingDoc ? "Uploading..." : "Upload Private Doc"}
              </Button>
            </form>
          </div>

          <Input
            id="kyc-review-notes"
            label="Verification Audit Notes (required to reject)"
            value={kycNotes}
            onChange={(e) => setKycNotes(e.target.value)}
            placeholder="e.g. Verified NID, site visit completed on Jan 1, bKash merchant confirmed"
          />

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="danger"
              disabled={busyId === verifyingOwner.userId}
              onClick={() =>
                handleSubmitKycDecision(verifyingOwner.userId, "rejected")
              }
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Reject Verification
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busyId === verifyingOwner.userId}
              onClick={() =>
                handleSubmitKycDecision(verifyingOwner.userId, "verified")
              }
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Approve KYC &amp; Unlock Publishing
            </Button>
          </div>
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
              name="editBusinessAddress"
              label="Business / office address"
              placeholder="Road, Block, Area"
              value={editBusinessAddress}
              onChange={(e) => setEditBusinessAddress(e.target.value)}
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
                      <div className="space-y-1">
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
                        <p className="text-[11px] text-muted">
                          {[
                            owner.nidVerified,
                            owner.phoneVerified,
                            owner.businessDocVerified,
                            owner.venuePhysicallyVerified,
                            owner.payoutAccountVerified,
                            owner.agreementSigned,
                          ].filter(Boolean).length}
                          /6 KYC checks &middot;{" "}
                          {owner.verificationDocuments.length} doc(s)
                        </p>
                      </div>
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
                        <Button
                          size="sm"
                          variant={
                            owner.verificationStatus === "verified"
                              ? "secondary"
                              : "primary"
                          }
                          disabled={isBusy}
                          onClick={() => startKycReview(owner)}
                        >
                          <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                          KYC ({[
                            owner.nidVerified,
                            owner.phoneVerified,
                            owner.businessDocVerified,
                            owner.venuePhysicallyVerified,
                            owner.payoutAccountVerified,
                            owner.agreementSigned,
                          ].filter(Boolean).length}/6)
                        </Button>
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
