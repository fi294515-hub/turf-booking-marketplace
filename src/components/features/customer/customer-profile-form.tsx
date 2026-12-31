"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CustomerProfileFormProps {
  initialFullName: string;
  initialPhone: string | null;
  initialPreferredCity: string;
  initialPreferredArea: string | null;
}

export function CustomerProfileForm({
  initialFullName,
  initialPhone,
  initialPreferredCity,
  initialPreferredArea,
}: CustomerProfileFormProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialFullName);
  const [phone, setPhone] = useState(initialPhone ?? "");
  const [preferredCity, setPreferredCity] = useState(initialPreferredCity);
  const [preferredArea, setPreferredArea] = useState(
    initialPreferredArea ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          preferredCity,
          preferredArea: preferredArea.trim() || null,
        }),
      });

      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to save profile.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text: "Your profile and booking preferences were saved.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while saving profile.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {feedback && (
        <Alert variant={feedback.type}>{feedback.text}</Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id="cust-full-name"
          label="Full Name"
          type="text"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <Input
          id="cust-phone"
          label="Bangladesh Mobile Number"
          type="tel"
          placeholder="+8801711000000"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Input
          id="cust-city"
          label="Preferred City"
          type="text"
          required
          value={preferredCity}
          onChange={(e) => setPreferredCity(e.target.value)}
        />
        <Input
          id="cust-area"
          label="Preferred Area (Optional)"
          type="text"
          placeholder="e.g. Dhanmondi, Uttara, Mirpur"
          value={preferredArea}
          onChange={(e) => setPreferredArea(e.target.value)}
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving..." : "Save Profile"}
        </Button>
      </div>
    </form>
  );
}
