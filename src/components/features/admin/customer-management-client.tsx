"use client";

import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { AdminCustomerListItem } from "@/services/admin-customers.service";

interface CustomerManagementClientProps {
  customers: AdminCustomerListItem[];
}

export function CustomerManagementClient({
  customers,
}: CustomerManagementClientProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSuspendToggle(customer: AdminCustomerListItem) {
    const action =
      customer.status === "suspended" ? "reactivate" : "suspend";
    let reason: string | undefined;

    if (action === "suspend") {
      const input = window.prompt(
        `Enter reason for suspending ${customer.fullName} (min 5 chars):`,
      );
      if (!input || input.trim().length < 5) return;
      reason = input.trim();
    }

    setBusyId(customer.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/users/suspend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: customer.id, action, reason }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to update customer status.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Customer ${customer.email} is now ${payload.data.status}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error updating customer account.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {customers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center text-sm text-muted">
          No customer accounts match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="bg-paper text-xs font-bold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone &amp; Area</th>
                <th className="px-4 py-3">Bookings</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-raised/40">
                  <td className="px-4 py-3.5">
                    <p className="font-bold text-ink">{c.fullName}</p>
                    <p className="text-xs text-muted">{c.email}</p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-muted">
                    <p className="font-medium text-ink">{c.phone ?? "—"}</p>
                    <p>
                      {c.preferredArea
                        ? `${c.preferredArea}, ${c.preferredCity ?? "Dhaka"}`
                        : (c.preferredCity ?? "—")}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-muted">
                    <p className="font-bold text-ink">{c.totalBookings} total</p>
                    <p className="text-lime">{c.confirmedBookings} confirmed</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge
                      variant={c.status === "active" ? "success" : "danger"}
                    >
                      {c.status}
                    </Badge>
                    {c.suspendedReason ? (
                      <p className="mt-1 max-w-xs truncate text-[11px] text-rose-300">
                        {c.suspendedReason}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-muted">
                    {formatDhakaDateTime(c.createdAt, {
                      hour: undefined,
                      minute: undefined,
                    })}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <Button
                      size="sm"
                      variant={c.status === "suspended" ? "secondary" : "danger"}
                      disabled={busyId === c.id}
                      onClick={() => void handleSuspendToggle(c)}
                    >
                      {c.status === "suspended" ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Reactivate
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          Suspend
                        </>
                      )}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
