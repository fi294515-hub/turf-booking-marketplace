"use client";

import {
  CheckCircle2,
  History,
  Loader2,
  PauseCircle,
  Plus,
  RefreshCw,
  Star,
  UserCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TURF_APPROVAL_LABELS } from "@/lib/config/constants";
import { TURF_FACILITY_OPTIONS } from "@/lib/config/facilities";
import { cn } from "@/lib/utils/cn";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { AdminOwnerListItem } from "@/services/admin-owners.service";
import type { AdminTurfListItem } from "@/services/admin-turfs.service";
import type { TurfApprovalStatus } from "@/types/domain";

interface TurfManagementClientProps {
  turfs: AdminTurfListItem[];
  owners: AdminOwnerListItem[];
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function statusBadgeVariant(
  status: TurfApprovalStatus,
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "approved":
      return "success";
    case "pending_review":
      return "warning";
    case "rejected":
    case "suspended":
      return "danger";
    default:
      return "neutral";
  }
}

export function TurfManagementClient({
  turfs,
  owners,
}: TurfManagementClientProps) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Create Turf Form state
  const [ownerId, setOwnerId] = useState(owners[0]?.userId ?? "");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("Dhaka");
  const [latitude, setLatitude] = useState("23.7465");
  const [longitude, setLongitude] = useState("90.3760");
  const [basePriceBdt, setBasePriceBdt] = useState("2500");
  const [slotDurationMinutes, setSlotDurationMinutes] = useState("60");
  const [turfType, setTurfType] = useState("7v7 Artificial Grass");
  const [dimensions, setDimensions] = useState("");
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>([
    "floodlights",
    "drinking_water",
  ]);
  const [initialStatus, setInitialStatus] = useState<
    "pending_review" | "approved"
  >("pending_review");
  const [creating, setCreating] = useState(false);

  const filteredTurfs =
    statusFilter === "all"
      ? turfs
      : turfs.filter((t) => t.approvalStatus === statusFilter);

  function toggleFacility(key: string) {
    setSelectedFacilities((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  async function handleCreateTurf(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setCreating(true);

    try {
      const res = await fetch("/api/admin/turfs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId,
          name,
          slug: slug || slugify(name),
          description,
          address,
          area,
          city,
          latitude: Number(latitude),
          longitude: Number(longitude),
          basePriceBdt,
          slotDurationMinutes: Number(slotDurationMinutes),
          turfType,
          dimensions: dimensions || undefined,
          facilities: selectedFacilities,
          initialStatus,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to create turf listing.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text: `Turf "${payload.data.name}" created (${payload.data.approval_status}).`,
      });
      setName("");
      setSlug("");
      setDescription("");
      setAddress("");
      setArea("");
      setShowCreate(false);
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error creating turf." });
    } finally {
      setCreating(false);
    }
  }

  async function handleApprovalAction(
    turf: AdminTurfListItem,
    action: "approve" | "reject" | "suspend" | "reactivate",
  ) {
    let reason: string | undefined;
    if (action === "reject" || action === "suspend") {
      const promptText =
        action === "reject"
          ? `Enter rejection reason for "${turf.name}" (min 5 chars):`
          : `Enter suspension reason for "${turf.name}" (min 5 chars):`;
      const input = window.prompt(promptText);
      if (!input || input.trim().length < 5) return;
      reason = input.trim();
    }

    setBusyId(turf.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/turfs/approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId: turf.id, action, reason }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to update turf status.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `"${turf.name}" updated to ${TURF_APPROVAL_LABELS[payload.data.approvalStatus as TurfApprovalStatus]}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating turf approval status.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleFeatured(turf: AdminTurfListItem) {
    setBusyId(turf.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/turfs/featured", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId: turf.id, isFeatured: !turf.isFeatured }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to update featured status.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `"${turf.name}" ${payload.data.isFeatured ? "marked as featured" : "removed from featured"}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating featured status.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReassignOwner(turf: AdminTurfListItem) {
    if (owners.length < 2) {
      setFeedback({
        type: "error",
        text: "At least two owner accounts are needed to reassign a turf.",
      });
      return;
    }

    const ownerListText = owners
      .map((o, idx) => `${idx + 1}. ${o.businessName} (${o.email})`)
      .join("\n");
    const chosenIndexStr = window.prompt(
      `Select new owner number for "${turf.name}":\n${ownerListText}`,
    );
    if (!chosenIndexStr) return;
    const chosen = owners[Number(chosenIndexStr) - 1];
    if (!chosen || chosen.userId === turf.ownerId) return;

    const reason = window.prompt(
      "Enter reason for owner reassignment (min 5 chars):",
    );
    if (!reason || reason.trim().length < 5) return;

    setBusyId(turf.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/turfs/reassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turfId: turf.id,
          newOwnerId: chosen.userId,
          reason: reason.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to reassign owner.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Reassigned "${turf.name}" to ${chosen.businessName}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while reassigning turf owner.",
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
            Turf Listings &amp; Approval Queue ({turfs.length})
          </h1>
          <p className="text-sm text-muted">
            Create, assign, review, approve, reject, suspend, and audit all
            marketplace turf listings.
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {showCreate ? "Close Form" : "Create & Assign Turf"}
        </Button>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {showCreate ? (
        <section className="rounded-xl border border-lime/35 bg-surface p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-ink">
            Create &amp; Assign New Turf Listing
          </h2>
          {owners.length === 0 ? (
            <Alert variant="warning">
              Create or invite at least one Turf Owner on{" "}
              <Link href="/admin/owners" className="font-semibold underline">
                Owners &amp; Verification
              </Link>{" "}
              before creating a turf listing.
            </Alert>
          ) : (
            <form onSubmit={handleCreateTurf} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="turf-owner-select"
                    className="block text-sm font-medium text-ink"
                  >
                    Assigned Owner
                  </label>
                  <select
                    id="turf-owner-select"
                    required
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    className="block w-full rounded-lg border border-control bg-paper px-3 py-2.5 text-sm text-ink"
                  >
                    {owners.map((o) => (
                      <option key={o.userId} value={o.userId}>
                        {o.businessName} ({o.email})
                      </option>
                    ))}
                  </select>
                </div>

                <Input
                  name="turfName"
                  label="Turf name"
                  placeholder="e.g. Dhanmondi Pitch Arena"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setSlug(slugify(e.target.value));
                  }}
                />
                <Input
                  name="turfSlug"
                  label="URL slug"
                  placeholder="dhanmondi-pitch-arena"
                  required
                  value={slug}
                  onChange={(e) => setSlug(slugify(e.target.value))}
                />
                <Input
                  name="turfCity"
                  label="City"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
                <Input
                  name="turfArea"
                  label="Area"
                  placeholder="Dhanmondi"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                />
                <Input
                  name="turfAddress"
                  label="Full street address"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
                <Input
                  name="turfLat"
                  label="Latitude"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                />
                <Input
                  name="turfLng"
                  label="Longitude"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                />
                <Input
                  name="turfPrice"
                  type="number"
                  min="0"
                  label="Base price per slot (BDT ৳)"
                  required
                  value={basePriceBdt}
                  onChange={(e) => setBasePriceBdt(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label
                    htmlFor="slot-duration"
                    className="block text-sm font-medium text-ink"
                  >
                    Slot duration
                  </label>
                  <select
                    id="slot-duration"
                    value={slotDurationMinutes}
                    onChange={(e) => setSlotDurationMinutes(e.target.value)}
                    className="block w-full rounded-lg border border-control bg-paper px-3 py-2.5 text-sm text-ink"
                  >
                    <option value="30">30 minutes</option>
                    <option value="60">60 minutes</option>
                    <option value="90">90 minutes</option>
                    <option value="120">120 minutes</option>
                  </select>
                </div>
                <Input
                  name="turfType"
                  label="Turf type"
                  placeholder="e.g. 7v7 FIFA Turf"
                  value={turfType}
                  onChange={(e) => setTurfType(e.target.value)}
                />
                <Input
                  name="turfDimensions"
                  label="Dimensions (optional)"
                  placeholder="e.g. 120ft x 70ft"
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label
                    htmlFor="initial-status"
                    className="block text-sm font-medium text-ink"
                  >
                    Initial approval status
                  </label>
                  <select
                    id="initial-status"
                    value={initialStatus}
                    onChange={(e) =>
                      setInitialStatus(
                        e.target.value as "pending_review" | "approved",
                      )
                    }
                    className="block w-full rounded-lg border border-control bg-paper px-3 py-2.5 text-sm text-ink"
                  >
                    <option value="pending_review">Pending Review</option>
                    <option value="approved">Approve &amp; Publish Now</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="turf-description"
                  className="block text-sm font-medium text-ink"
                >
                  Description (minimum 20 characters)
                </label>
                <textarea
                  id="turf-description"
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="block w-full rounded-lg border border-control bg-paper px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  placeholder="Describe pitch surface quality, lighting, parking, and surroundings..."
                />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-ink">Facilities</p>
                <div className="flex flex-wrap gap-2">
                  {TURF_FACILITY_OPTIONS.map((f) => {
                    const active = selectedFacilities.includes(f.key);
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => toggleFacility(f.key)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                          active
                            ? "border-lime/50 bg-violet text-white"
                            : "border-control bg-paper text-muted hover:bg-paper",
                        )}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowCreate(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={creating}>
                  {creating ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  Create Turf Listing
                </Button>
              </div>
            </form>
          )}
        </section>
      ) : null}

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          ["all", "pending_review", "approved", "rejected", "suspended"] as const
        ).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors",
              statusFilter === status
                ? "border-lime/50 bg-violet text-white"
                : "border-control bg-paper text-muted hover:bg-paper",
            )}
          >
            {status === "all"
              ? `All (${turfs.length})`
              : `${TURF_APPROVAL_LABELS[status]} (${turfs.filter((t) => t.approvalStatus === status).length})`}
          </button>
        ))}
      </div>

      {filteredTurfs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center text-sm text-muted">
          No turf listings match this approval filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTurfs.map((turf) => {
            const isBusy = busyId === turf.id;
            const historyOpen = expandedHistoryId === turf.id;
            const priceLabel = formatBdtFromPaisa(
              parseNumericStringToPaisa(turf.basePriceBdt.toFixed(2)),
            );

            return (
              <article
                key={turf.id}
                className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-ink">
                        {turf.name}
                      </h3>
                      <Badge variant={statusBadgeVariant(turf.approvalStatus)}>
                        {TURF_APPROVAL_LABELS[turf.approvalStatus]}
                      </Badge>
                      {turf.isFeatured ? (
                        <Badge variant="info">Featured</Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted">
                      {turf.address}, {turf.area}, {turf.city} ·{" "}
                      <strong>{priceLabel}</strong> / {turf.slotDurationMinutes}m
                    </p>
                    <p className="text-xs text-muted">
                      Assigned Owner: <strong>{turf.ownerName}</strong> (
                      {turf.ownerEmail})
                    </p>
                    {turf.rejectionReason ? (
                      <p className="text-xs font-medium text-rose-300">
                        Latest reason: {turf.rejectionReason}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {turf.approvalStatus === "approved" ? (
                      <Link
                        href={`/turfs/${turf.slug}`}
                        className="inline-flex h-9 items-center rounded-lg border border-control bg-paper px-3 text-xs font-medium text-muted hover:bg-paper"
                      >
                        View Public Page
                      </Link>
                    ) : null}

                    {turf.approvalStatus === "pending_review" ||
                    turf.approvalStatus === "draft" ||
                    turf.approvalStatus === "rejected" ? (
                      <Button
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleApprovalAction(turf, "approve")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve
                      </Button>
                    ) : null}

                    {turf.approvalStatus === "pending_review" ? (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={isBusy}
                        onClick={() => handleApprovalAction(turf, "reject")}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Reject
                      </Button>
                    ) : null}

                    {turf.approvalStatus === "approved" ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => handleToggleFeatured(turf)}
                        >
                          <Star className="h-3.5 w-3.5" aria-hidden="true" />
                          {turf.isFeatured ? "Unfeature" : "Feature"}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isBusy}
                          onClick={() => handleApprovalAction(turf, "suspend")}
                        >
                          <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Suspend
                        </Button>
                      </>
                    ) : null}

                    {turf.approvalStatus === "suspended" ? (
                      <Button
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleApprovalAction(turf, "reactivate")}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Reactivate
                      </Button>
                    ) : null}

                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => handleReassignOwner(turf)}
                    >
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Reassign
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setExpandedHistoryId(historyOpen ? null : turf.id)
                      }
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      History ({turf.approvalHistory.length})
                    </Button>
                  </div>
                </div>

                {historyOpen ? (
                  <div className="border-t border-line/70 pt-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Approval &amp; Governance History
                    </h4>
                    {turf.approvalHistory.length === 0 ? (
                      <p className="mt-2 text-xs text-muted">
                        No approval history entries recorded.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {turf.approvalHistory.map((h) => (
                          <li
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-paper px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-ink">
                                {h.fromStatus
                                  ? `${TURF_APPROVAL_LABELS[h.fromStatus]} → `
                                  : ""}
                                {TURF_APPROVAL_LABELS[h.toStatus]}
                              </span>
                              <span className="ml-2 text-muted">
                                by {h.actorName}
                              </span>
                              {h.reason ? (
                                <p className="mt-0.5 text-muted">
                                  Reason: {h.reason}
                                </p>
                              ) : null}
                            </div>
                            <span className="text-muted">
                              {formatDhakaDateTime(h.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
