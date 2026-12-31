"use client";

import { Loader2, ShieldAlert, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AdminAccountTools() {
  // Owner invitation state
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [city, setCity] = useState("Dhaka");
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteResult, setInviteResult] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Account suspension state
  const [targetUserId, setTargetUserId] = useState("");
  const [action, setAction] = useState<"suspend" | "reactivate">("suspend");
  const [reason, setReason] = useState("");
  const [suspendLoading, setSuspendLoading] = useState(false);
  const [suspendResult, setSuspendResult] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleInviteOwner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteResult(null);
    setInviteLoading(true);
    try {
      const response = await fetch("/api/admin/owners/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: ownerEmail,
          fullName: ownerName,
          businessName,
          businessPhone,
          city,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setInviteResult({
          type: "error",
          text: payload?.error?.message ?? "Failed to invite owner.",
        });
        return;
      }
      setInviteResult({
        type: "success",
        text: `Invitation sent to ${payload.data.email} for ${payload.data.businessName}.`,
      });
      setOwnerEmail("");
      setOwnerName("");
      setBusinessName("");
      setBusinessPhone("");
    } catch {
      setInviteResult({ type: "error", text: "Network error sending invite." });
    } finally {
      setInviteLoading(false);
    }
  }

  async function handleSuspension(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuspendResult(null);
    setSuspendLoading(true);
    try {
      const response = await fetch("/api/admin/users/suspend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: targetUserId,
          action,
          reason: reason.trim() || undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSuspendResult({
          type: "error",
          text: payload?.error?.message ?? "Failed to update account status.",
        });
        return;
      }
      setSuspendResult({
        type: "success",
        text: `Account ${payload.data.email} is now ${payload.data.status}.`,
      });
      setTargetUserId("");
      setReason("");
    } catch {
      setSuspendResult({
        type: "error",
        text: "Network error updating account status.",
      });
    } finally {
      setSuspendLoading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Invite Turf Owner
            </h2>
            <p className="text-xs text-slate-500">
              Creates an owner account, profile record, and sends a secure invite link.
            </p>
          </div>
        </div>

        <form onSubmit={handleInviteOwner} className="space-y-3.5">
          {inviteResult ? (
            <Alert variant={inviteResult.type}>{inviteResult.text}</Alert>
          ) : null}

          <Input
            name="ownerName"
            label="Owner full name"
            placeholder="e.g. Kamal Uddin"
            required
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
          />
          <Input
            name="ownerEmail"
            type="email"
            label="Owner email"
            placeholder="owner@arena.com"
            required
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
          />
          <Input
            name="businessName"
            label="Turf / business name"
            placeholder="e.g. Green Pitch Arena"
            required
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              name="businessPhone"
              label="Business mobile (BD)"
              placeholder="017XXXXXXXX"
              required
              value={businessPhone}
              onChange={(e) => setBusinessPhone(e.target.value)}
            />
            <Input
              name="city"
              label="City"
              placeholder="Dhaka"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={inviteLoading} className="w-full">
            {inviteLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            Send secure owner invitation
          </Button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Account Suspension Control
            </h2>
            <p className="text-xs text-slate-500">
              Immediately revokes restricted portal access and logs an audit entry.
            </p>
          </div>
        </div>

        <form onSubmit={handleSuspension} className="space-y-3.5">
          {suspendResult ? (
            <Alert variant={suspendResult.type}>{suspendResult.text}</Alert>
          ) : null}

          <Input
            name="targetUserId"
            label="Target user UUID"
            placeholder="00000000-0000-0000-0000-000000000000"
            required
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
          />

          <div className="space-y-1.5">
            <label
              htmlFor="suspension-action"
              className="block text-sm font-medium text-slate-800"
            >
              Action
            </label>
            <select
              id="suspension-action"
              value={action}
              onChange={(e) =>
                setAction(e.target.value as "suspend" | "reactivate")
              }
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            >
              <option value="suspend">Suspend account</option>
              <option value="reactivate">Reactivate account</option>
            </select>
          </div>

          <Input
            name="reason"
            label="Audit reason"
            placeholder="Explain why this account is being suspended or reactivated"
            required={action === "suspend"}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />

          <Button
            type="submit"
            variant={action === "suspend" ? "danger" : "primary"}
            disabled={suspendLoading}
            className="w-full"
          >
            {suspendLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {action === "suspend" ? "Suspend account" : "Reactivate account"}
          </Button>
        </form>
      </section>
    </div>
  );
}
