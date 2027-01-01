"use client";

import { Megaphone, Tag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type {
  AnnouncementItem,
  PromotionItem,
} from "@/services/admin-communications.service";

interface CommunicationsClientProps {
  announcements: AnnouncementItem[];
  promotions: PromotionItem[];
}

export function CommunicationsClient({
  announcements,
  promotions,
}: CommunicationsClientProps) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Announcement form
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annTarget, setAnnTarget] = useState<"all" | "customer" | "owner">("all");

  // Promotion form
  const [promoCode, setPromoCode] = useState("");
  const [promoTitle, setPromoTitle] = useState("");
  const [promoPercent, setPromoPercent] = useState("10");
  const [promoMaxBdt, setPromoMaxBdt] = useState("");
  const [promoLimit, setPromoLimit] = useState("");

  async function handleCreateAnnouncement(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: annTitle,
          body: annBody,
          targetRole: annTarget,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to publish announcement.",
        });
        return;
      }
      setAnnTitle("");
      setAnnBody("");
      setFeedback({ type: "success", text: "Announcement published." });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while publishing announcement.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAnnouncement(item: AnnouncementItem) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/announcements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to toggle announcement.",
        });
        return;
      }
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while toggling announcement.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePromotion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: promoCode,
          title: promoTitle,
          discountPercent: Number(promoPercent),
          maxDiscountBdt: promoMaxBdt === "" ? null : Number(promoMaxBdt),
          usageLimit: promoLimit === "" ? null : Number(promoLimit),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to create promotion.",
        });
        return;
      }
      setPromoCode("");
      setPromoTitle("");
      setPromoMaxBdt("");
      setPromoLimit("");
      setFeedback({
        type: "success",
        text: `Promotion ${payload.data.code} created.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while creating promotion.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePromotion(item: PromotionItem) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/promotions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to toggle promotion.",
        });
        return;
      }
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while toggling promotion.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {/* Platform Announcements */}
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-lime" aria-hidden="true" />
          <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
            Platform Announcements ({announcements.length})
          </h2>
        </div>

        <form
          onSubmit={handleCreateAnnouncement}
          className="grid gap-3 border-b border-line pb-5 sm:grid-cols-3"
        >
          <Input
            name="annTitle"
            label="Announcement title"
            placeholder="e.g. Eid Night Slot Schedule"
            required
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
          />
          <div className="space-y-1.5">
            <label
              htmlFor="annTarget"
              className="block text-sm font-bold text-ink"
            >
              Target audience
            </label>
            <select
              id="annTarget"
              value={annTarget}
              onChange={(e) =>
                setAnnTarget(e.target.value as "all" | "customer" | "owner")
              }
              className="h-11 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink"
            >
              <option value="all">All Users</option>
              <option value="customer">Customers Only</option>
              <option value="owner">Turf Owners Only</option>
            </select>
          </div>
          <div className="flex items-end">
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              Publish Notice
            </Button>
          </div>
          <div className="sm:col-span-3">
            <Input
              name="annBody"
              label="Message body"
              placeholder="Write clear operational details for players or turf owners..."
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
            />
          </div>
        </form>

        {announcements.length === 0 ? (
          <p className="text-xs text-muted">No announcements published yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {announcements.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-ink">{a.title}</span>
                    <Badge variant={a.isActive ? "success" : "neutral"}>
                      {a.isActive ? "Active" : "Paused"}
                    </Badge>
                    <Badge variant="info">{a.targetRole}</Badge>
                  </div>
                  <p className="text-muted">{a.body}</p>
                  <p className="text-[11px] text-control">
                    {formatDhakaDateTime(a.createdAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleToggleAnnouncement(a)}
                >
                  {a.isActive ? "Pause" : "Activate"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Promotions */}
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center gap-2">
          <Tag className="h-5 w-5 text-accent" aria-hidden="true" />
          <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
            Promotions &amp; Campaign Codes ({promotions.length})
          </h2>
        </div>

        <form
          onSubmit={handleCreatePromotion}
          className="grid gap-3 border-b border-line pb-5 sm:grid-cols-2 lg:grid-cols-5"
        >
          <Input
            name="promoCode"
            label="Promo code"
            placeholder="KICKOFF10"
            required
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
          />
          <Input
            name="promoTitle"
            label="Campaign title"
            placeholder="Launch Week Offer"
            required
            value={promoTitle}
            onChange={(e) => setPromoTitle(e.target.value)}
          />
          <Input
            name="promoPercent"
            type="number"
            min={1}
            max={100}
            label="Discount %"
            required
            value={promoPercent}
            onChange={(e) => setPromoPercent(e.target.value)}
          />
          <Input
            name="promoMaxBdt"
            type="number"
            min={0}
            label="Max discount (৳)"
            placeholder="Optional"
            value={promoMaxBdt}
            onChange={(e) => setPromoMaxBdt(e.target.value)}
          />
          <Input
            name="promoLimit"
            type="number"
            min={1}
            label="Usage limit"
            placeholder="Unlimited"
            value={promoLimit}
            onChange={(e) => setPromoLimit(e.target.value)}
          />
          <div className="sm:col-span-2 lg:col-span-5 flex justify-end">
            <Button type="submit" disabled={busy}>
              Create Promotion
            </Button>
          </div>
        </form>

        {promotions.length === 0 ? (
          <p className="text-xs text-muted">No promotions created yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {promotions.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-lime">
                      {p.code}
                    </span>
                    <span className="font-bold text-ink">{p.title}</span>
                    <Badge variant={p.isActive ? "success" : "neutral"}>
                      {p.isActive ? "Active" : "Paused"}
                    </Badge>
                  </div>
                  <p className="text-muted">
                    {p.discountPercent}% off
                    {p.maxDiscountBdt !== null ? ` (max ৳${p.maxDiscountBdt})` : ""}{" "}
                    · Used {p.usageCount}
                    {p.usageLimit !== null ? ` / ${p.usageLimit}` : ""} times
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleTogglePromotion(p)}
                >
                  {p.isActive ? "Pause" : "Activate"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
