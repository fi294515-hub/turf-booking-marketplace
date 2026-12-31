"use client";

import { ExternalLink, FileImage, Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

export function EvidenceLinkButton({ paymentId }: { paymentId: string }) {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleOpen() {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(
        `/api/payments/evidence?paymentId=${encodeURIComponent(paymentId)}`,
        { cache: "no-store" },
      );
      const payload = await res.json();
      if (!res.ok || !payload?.data?.signedUrl) {
        setErr(payload?.error?.message ?? "Unable to load evidence.");
        return;
      }
      window.open(payload.data.signedUrl, "_blank", "noopener,noreferrer");
    } catch {
      setErr("Network error loading evidence.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant="secondary"
        disabled={loading}
        onClick={() => void handleOpen()}
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <FileImage className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        View Evidence
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </Button>
      {err ? <span className="text-[11px] text-rose-300">{err}</span> : null}
    </div>
  );
}
