"use client";

import {
  Ban,
  Clock,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Star,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BUSINESS_TIMEZONE_OFFSET,
  TURF_APPROVAL_LABELS,
} from "@/lib/config/constants";
import {
  DAY_OF_WEEK_LABELS,
  TURF_FACILITY_OPTIONS,
} from "@/lib/config/facilities";
import { compressImageForUpload } from "@/lib/utils/image-compress";
import { cn } from "@/lib/utils/cn";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { OwnerTurfDetail } from "@/services/owner-turfs.service";

interface OwnerTurfManagerProps {
  turfs: OwnerTurfDetail[];
  todayDhaka: string;
}

type ManagerTab = "details" | "images" | "schedule" | "blocks";

function buildDefaultWeek(
  existing: OwnerTurfDetail["operatingHours"],
): { dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean }[] {
  const byDay = new Map(existing.map((d) => [d.dayOfWeek, d]));
  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    const found = byDay.get(dayOfWeek);
    return {
      dayOfWeek,
      openTime: found?.openTime ?? "06:00",
      closeTime: found?.closeTime ?? "23:00",
      isClosed: found?.isClosed ?? false,
    };
  });
}

function TurfEditorPanel({
  turf,
  todayDhaka,
}: {
  turf: OwnerTurfDetail;
  todayDhaka: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<ManagerTab>("details");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Details form
  const [name, setName] = useState(turf.name);
  const [description, setDescription] = useState(turf.description);
  const [address, setAddress] = useState(turf.address);
  const [area, setArea] = useState(turf.area);
  const [city, setCity] = useState(turf.city);
  const [latitude, setLatitude] = useState(String(turf.latitude));
  const [longitude, setLongitude] = useState(String(turf.longitude));
  const [contactPhone, setContactPhone] = useState(turf.contactPhone ?? "");
  const [turfType, setTurfType] = useState(turf.turfType ?? "");
  const [dimensions, setDimensions] = useState(turf.dimensions ?? "");
  const [rules, setRules] = useState(turf.rules ?? "");
  const [basePriceBdt, setBasePriceBdt] = useState(String(turf.basePriceBdt));
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(
    String(turf.slotDurationMinutes),
  );
  const [facilities, setFacilities] = useState<string[]>(turf.facilities);

  // Image upload
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageAlt, setImageAlt] = useState("");

  // Operating hours
  const [weekHours, setWeekHours] = useState(() =>
    buildDefaultWeek(turf.operatingHours),
  );

  // Pricing rule form
  const [ruleDay, setRuleDay] = useState<string>("all");
  const [ruleStart, setRuleStart] = useState("18:00");
  const [ruleEnd, setRuleEnd] = useState("23:00");
  const [rulePrice, setRulePrice] = useState(String(turf.basePriceBdt));
  const [ruleLabel, setRuleLabel] = useState("Evening Floodlight");

  // Blocked period form
  const [blockDate, setBlockDate] = useState(todayDhaka);
  const [blockStart, setBlockStart] = useState("14:00");
  const [blockEnd, setBlockEnd] = useState("16:00");
  const [blockType, setBlockType] = useState<
    "manual" | "maintenance" | "holiday" | "private_event"
  >("maintenance");
  const [blockReason, setBlockReason] = useState("");

  function toggleFacility(key: string) {
    setFacilities((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  async function handleSaveDetails(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch("/api/owner/turfs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turfId: turf.id,
          name,
          description,
          address,
          area,
          city,
          latitude: Number(latitude),
          longitude: Number(longitude),
          contactPhone: contactPhone || "",
          turfType: turfType || null,
          dimensions: dimensions || null,
          rules: rules || null,
          basePriceBdt,
          slotDurationMinutes: Number(slotDurationMinutes),
          facilities,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to update turf.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: payload?.data?.reapprovalRequired
          ? "Turf details saved. Because sensitive listing fields were modified, your listing has been queued for administrator re-approval."
          : "Turf details saved successfully.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while saving turf details.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleImageUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!imageFile) {
      setFeedback({ type: "error", text: "Choose an image file first." });
      return;
    }
    setFeedback(null);
    setBusy(true);
    try {
      const compressedFile = await compressImageForUpload(imageFile);
      const fd = new FormData();
      fd.set("turfId", turf.id);
      fd.set("file", compressedFile);
      if (imageAlt.trim()) fd.set("altText", imageAlt.trim());

      const res = await fetch("/api/owner/turfs/images", {
        method: "POST",
        body: fd,
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Image upload failed.",
        });
        return;
      }
      setFeedback({ type: "success", text: "Turf photo uploaded." });
      setImageFile(null);
      setImageAlt("");
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while uploading turf photo.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleImageAction(
    imageId: string,
    action: "set_primary" | "delete",
  ) {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch("/api/owner/turfs/images", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId: turf.id, imageId, action }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Image action failed.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text:
          action === "set_primary"
            ? "Updated primary turf photo."
            : "Removed turf photo.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating turf photo.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOperatingHours(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch("/api/owner/turfs/operating-hours", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId: turf.id, days: weekHours }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to save operating hours.",
        });
        return;
      }
      setFeedback({ type: "success", text: "Weekly operating hours saved." });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while saving operating hours.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePricingRule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch("/api/owner/turfs/pricing-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turfId: turf.id,
          dayOfWeek: ruleDay === "all" ? null : Number(ruleDay),
          startTime: ruleStart,
          endTime: ruleEnd,
          priceBdt: rulePrice,
          label: ruleLabel.trim() || null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to add pricing rule.",
        });
        return;
      }
      setFeedback({ type: "success", text: "Pricing rule added." });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while adding pricing rule.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePricingRule(ruleId: string) {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch("/api/owner/turfs/pricing-rules", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId: turf.id, ruleId }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to remove pricing rule.",
        });
        return;
      }
      setFeedback({ type: "success", text: "Pricing rule removed." });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while removing pricing rule.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateBlockedPeriod(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const startsAt = `${blockDate}T${blockStart}:00${BUSINESS_TIMEZONE_OFFSET}`;
      const endsAt = `${blockDate}T${blockEnd}:00${BUSINESS_TIMEZONE_OFFSET}`;

      const res = await fetch("/api/owner/turfs/blocked-periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turfId: turf.id,
          startsAt,
          endsAt,
          blockType,
          reason: blockReason,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to create blocked period.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Blocked period added and synchronized with live slot availability.",
      });
      setBlockReason("");
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while creating blocked period.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBlockedPeriod(periodId: string) {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch("/api/owner/turfs/blocked-periods", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId: turf.id, periodId }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to remove blocked period.",
        });
        return;
      }
      setFeedback({ type: "success", text: "Blocked period removed." });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while removing blocked period.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-ink">{turf.name}</h2>
            <Badge
              variant={
                turf.approvalStatus === "approved"
                  ? "success"
                  : turf.approvalStatus === "pending_review"
                    ? "warning"
                    : "danger"
              }
            >
              {TURF_APPROVAL_LABELS[turf.approvalStatus]}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {turf.area}, {turf.city} · Approval status is controlled exclusively
            by platform administrators.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["details", "Facility Info"],
              ["images", `Photos (${turf.images.length})`],
              ["schedule", "Hours & Pricing"],
              ["blocks", `Blocked Periods (${turf.blockedPeriods.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setFeedback(null);
              }}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors",
                tab === key
                  ? "bg-violet text-white"
                  : "border border-line bg-paper text-muted hover:bg-raised",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

        {tab === "details" ? (
          <form onSubmit={handleSaveDetails} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Input
                name="name"
                label="Turf name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                name="city"
                label="City"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <Input
                name="area"
                label="Area"
                required
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />
              <Input
                name="address"
                label="Full address"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
              <Input
                name="latitude"
                label="Latitude"
                required
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
              />
              <Input
                name="longitude"
                label="Longitude"
                required
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
              />
              <Input
                name="basePriceBdt"
                type="number"
                min="0"
                label="Base price per slot (৳ BDT)"
                required
                value={basePriceBdt}
                onChange={(e) => setBasePriceBdt(e.target.value)}
              />
              <div className="space-y-1.5">
                <label
                  htmlFor="owner-slot-duration"
                  className="block text-sm font-bold text-ink"
                >
                  Slot duration
                </label>
                <div className="relative">
                  <select
                    id="owner-slot-duration"
                    value={slotDurationMinutes}
                    onChange={(e) => setSlotDurationMinutes(e.target.value)}
                    className="block min-h-11 w-full appearance-none rounded-lg border border-control bg-paper py-2.5 pr-9 pl-3.5 text-sm text-ink transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  >
                    <option value="30">30 minutes</option>
                    <option value="60">60 minutes</option>
                    <option value="90">90 minutes</option>
                    <option value="120">120 minutes</option>
                  </select>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              </div>
              <Input
                name="contactPhone"
                label="Facility contact (BD)"
                placeholder="017XXXXXXXX"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
              />
              <Input
                name="turfType"
                label="Turf type"
                placeholder="e.g. 7v7 FIFA Turf"
                value={turfType}
                onChange={(e) => setTurfType(e.target.value)}
              />
              <Input
                name="dimensions"
                label="Dimensions"
                placeholder="e.g. 120ft x 70ft"
                value={dimensions}
                onChange={(e) => setDimensions(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="owner-turf-desc"
                className="block text-sm font-medium text-ink"
              >
                Description
              </label>
              <textarea
                id="owner-turf-desc"
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="block w-full rounded-lg border border-control bg-paper px-3.5 py-2.5 text-sm text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="owner-turf-rules"
                className="block text-sm font-medium text-ink"
              >
                Venue rules &amp; policies
              </label>
              <textarea
                id="owner-turf-rules"
                rows={2}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                placeholder="e.g. Turf shoes only, arrive 10 minutes early..."
                className="block w-full rounded-lg border border-control bg-paper px-3.5 py-2.5 text-sm text-ink"
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">Facilities</p>
              <div className="flex flex-wrap gap-2">
                {TURF_FACILITY_OPTIONS.map((f) => {
                  const active = facilities.includes(f.key);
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

            <div className="flex justify-end">
              <Button type="submit" disabled={busy}>
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                Save Facility Changes
              </Button>
            </div>
          </form>
        ) : null}

        {tab === "images" ? (
          <div className="space-y-6">
            <form
              onSubmit={handleImageUpload}
              className="grid gap-4 rounded-xl border border-line bg-paper p-4 sm:grid-cols-12"
            >
              <div className="space-y-1 sm:col-span-5">
                <label
                  htmlFor="turf-photo-file"
                  className="block text-xs font-semibold text-muted"
                >
                  Upload photo (JPEG, PNG, WebP · max 5 MB)
                </label>
                <input
                  id="turf-photo-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-violet file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-violet-hover"
                />
              </div>
              <div className="sm:col-span-4">
                <Input
                  name="imageAlt"
                  label="Caption / alt text (optional)"
                  placeholder="e.g. Main floodlit pitch view"
                  value={imageAlt}
                  onChange={(e) => setImageAlt(e.target.value)}
                />
              </div>
              <div className="flex items-end sm:col-span-3">
                <Button type="submit" disabled={busy} className="w-full h-[42px]">
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  Upload Photo
                </Button>
              </div>
            </form>

            {turf.images.length === 0 ? (
              <p className="text-sm text-muted">
                No photos uploaded yet. Add clear daylight and floodlight photos
                of your turf to help customers decide.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {turf.images.map((img) => (
                  <div
                    key={img.id}
                    className="overflow-hidden rounded-xl border border-line bg-surface"
                  >
                    <div className="relative aspect-[16/10] bg-raised">
                      <Image
                        src={img.publicUrl}
                        alt={img.altText ?? turf.name}
                        fill
                        sizes="(max-width: 768px) 100vw, 33vw"
                        className="object-cover"
                      />
                      {img.isPrimary ? (
                        <span className="absolute top-2 left-2 rounded-full bg-violet px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          Primary
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-2 p-3">
                      {!img.isPrimary ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            handleImageAction(img.id, "set_primary")
                          }
                        >
                          <Star className="h-3.5 w-3.5" aria-hidden="true" />
                          Set Primary
                        </Button>
                      ) : (
                        <span className="text-xs text-muted">Cover image</span>
                      )}
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => handleImageAction(img.id, "delete")}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {tab === "schedule" ? (
          <div className="space-y-8">
            <form onSubmit={handleSaveOperatingHours} className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Clock className="h-4 w-4 text-lime" aria-hidden="true" />
                  Weekly Operating Hours (Asia/Dhaka)
                </h3>
                <Button type="submit" size="sm" disabled={busy}>
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Weekly Hours
                </Button>
              </div>

              <div className="divide-y divide-line/70 rounded-xl border border-line">
                {weekHours.map((day, idx) => (
                  <div
                    key={day.dayOfWeek}
                    className="grid items-center gap-3 px-4 py-2.5 sm:grid-cols-12"
                  >
                    <span className="text-sm font-medium text-ink sm:col-span-3">
                      {DAY_OF_WEEK_LABELS[day.dayOfWeek]}
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs text-muted sm:col-span-3">
                      <input
                        type="checkbox"
                        checked={day.isClosed}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setWeekHours((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, isClosed: checked } : row,
                            ),
                          );
                        }}
                      />
                      Closed
                    </label>
                    <div className="flex items-center gap-2 sm:col-span-6">
                      <input
                        type="time"
                        disabled={day.isClosed}
                        value={day.openTime}
                        onChange={(e) => {
                          const val = e.target.value;
                          setWeekHours((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, openTime: val } : row,
                            ),
                          );
                        }}
                        className="rounded-lg border border-control px-2.5 py-1.5 text-xs disabled:bg-raised"
                      />
                      <span className="text-xs text-muted">to</span>
                      <input
                        type="time"
                        disabled={day.isClosed}
                        value={day.closeTime}
                        onChange={(e) => {
                          const val = e.target.value;
                          setWeekHours((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, closeTime: val } : row,
                            ),
                          );
                        }}
                        className="rounded-lg border border-control px-2.5 py-1.5 text-xs disabled:bg-raised"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </form>

            <div className="space-y-4 border-t border-line pt-6">
              <h3 className="text-sm font-semibold text-ink">
                Time-Period Dynamic Pricing Rules
              </h3>

              <form
                onSubmit={handleCreatePricingRule}
                className="grid gap-3 rounded-xl border border-line bg-paper p-4 sm:grid-cols-6"
              >
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted" htmlFor="rule-day">
                    Day
                  </label>
                  <select
                    id="rule-day"
                    value={ruleDay}
                    onChange={(e) => setRuleDay(e.target.value)}
                    className="w-full rounded-lg border border-control bg-paper px-2.5 py-2 text-xs"
                  >
                    <option value="all">Every Day</option>
                    {DAY_OF_WEEK_LABELS.map((d, i) => (
                      <option key={d} value={String(i)}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted" htmlFor="rule-start">
                    Start
                  </label>
                  <input
                    id="rule-start"
                    type="time"
                    value={ruleStart}
                    onChange={(e) => setRuleStart(e.target.value)}
                    className="w-full rounded-lg border border-control bg-paper px-2.5 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted" htmlFor="rule-end">
                    End
                  </label>
                  <input
                    id="rule-end"
                    type="time"
                    value={ruleEnd}
                    onChange={(e) => setRuleEnd(e.target.value)}
                    className="w-full rounded-lg border border-control bg-paper px-2.5 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted" htmlFor="rule-price">
                    Price (৳)
                  </label>
                  <input
                    id="rule-price"
                    type="number"
                    min="0"
                    value={rulePrice}
                    onChange={(e) => setRulePrice(e.target.value)}
                    className="w-full rounded-lg border border-control bg-paper px-2.5 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted" htmlFor="rule-label">
                    Label
                  </label>
                  <input
                    id="rule-label"
                    type="text"
                    value={ruleLabel}
                    onChange={(e) => setRuleLabel(e.target.value)}
                    className="w-full rounded-lg border border-control bg-paper px-2.5 py-2 text-xs"
                  />
                </div>
                <div className="flex items-end">
                  <Button type="submit" size="sm" disabled={busy} className="w-full h-[34px]">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Rule
                  </Button>
                </div>
              </form>

              {turf.pricingRules.length === 0 ? (
                <p className="text-xs text-muted">
                  No special pricing rules configured. Base slot rate applies to
                  all open hours.
                </p>
              ) : (
                <ul className="divide-y divide-line/70 rounded-xl border border-line">
                  {turf.pricingRules.map((rule) => (
                    <li
                      key={rule.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-ink">
                          {rule.label ?? "Custom Rate"}
                        </span>
                        <span className="ml-2 text-muted">
                          {rule.dayOfWeek !== null
                            ? DAY_OF_WEEK_LABELS[rule.dayOfWeek]
                            : "Every day"}{" "}
                          · {rule.startTime}–{rule.endTime}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-lime">
                          {formatBdtFromPaisa(
                            parseNumericStringToPaisa(rule.priceBdt.toFixed(2)),
                          )}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => handleDeletePricingRule(rule.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}

        {tab === "blocks" ? (
          <div className="space-y-5">
            <form
              onSubmit={handleCreateBlockedPeriod}
              className="space-y-4 rounded-xl border border-line bg-paper p-4"
            >
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Ban className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  Block Date, Slot, or Maintenance Window
                </h3>
                <p className="text-xs text-muted">
                  Blocked periods immediately prevent new customer requests and
                  cannot overwrite existing confirmed bookings.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Input
                  name="blockDate"
                  type="date"
                  label="Date (Asia/Dhaka)"
                  required
                  value={blockDate}
                  onChange={(e) => setBlockDate(e.target.value)}
                />
                <Input
                  name="blockStart"
                  type="time"
                  label="Start time"
                  required
                  value={blockStart}
                  onChange={(e) => setBlockStart(e.target.value)}
                />
                <Input
                  name="blockEnd"
                  type="time"
                  label="End time"
                  required
                  value={blockEnd}
                  onChange={(e) => setBlockEnd(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label
                    htmlFor="block-type"
                    className="block text-sm font-medium text-ink"
                  >
                    Block type
                  </label>
                  <select
                    id="block-type"
                    value={blockType}
                    onChange={(e) =>
                      setBlockType(
                        e.target.value as
                          | "manual"
                          | "maintenance"
                          | "holiday"
                          | "private_event",
                      )
                    }
                    className="block w-full rounded-lg border border-control bg-paper px-3 py-2.5 text-sm text-ink"
                  >
                    <option value="maintenance">Maintenance</option>
                    <option value="manual">Manual Slot Block</option>
                    <option value="holiday">Holiday</option>
                    <option value="private_event">Private Event</option>
                  </select>
                </div>
                <Input
                  name="blockReason"
                  label="Reason"
                  placeholder="e.g. Turf brushing"
                  required
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={busy}>
                  Add Blocked Period
                </Button>
              </div>
            </form>

            {turf.blockedPeriods.length === 0 ? (
              <p className="text-sm text-muted">
                No blocked or maintenance periods scheduled.
              </p>
            ) : (
              <ul className="divide-y divide-line/70 rounded-xl border border-line">
                {turf.blockedPeriods.map((bp) => (
                  <li
                    key={bp.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Badge variant="warning">{bp.blockType}</Badge>
                        <span className="font-semibold text-ink">
                          {bp.reason}
                        </span>
                      </div>
                      <p className="text-muted">
                        {formatDhakaDateTime(bp.startsAt)} →{" "}
                        {formatDhakaDateTime(bp.endsAt)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => handleDeleteBlockedPeriod(bp.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function OwnerTurfManager({ turfs, todayDhaka }: OwnerTurfManagerProps) {
  const [selectedId, setSelectedId] = useState(turfs[0]?.id ?? "");

  if (turfs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center text-sm text-muted">
        No turfs have been assigned to your owner account yet. Contact the
        platform administrator to register and assign your turf facility.
      </div>
    );
  }

  const activeTurf = turfs.find((t) => t.id === selectedId) ?? turfs[0];

  return (
    <div className="space-y-5">
      {turfs.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {turfs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedId(t.id)}
              className={cn(
                "rounded-full border px-4 py-1.5 text-xs font-semibold cursor-pointer",
                t.id === activeTurf.id
                  ? "border-lime/50 bg-violet text-white"
                  : "border-control bg-paper text-muted hover:bg-paper",
              )}
            >
              {t.name} ({t.area})
            </button>
          ))}
        </div>
      ) : null}

      <TurfEditorPanel
        key={activeTurf.id}
        turf={activeTurf}
        todayDhaka={todayDhaka}
      />
    </div>
  );
}
