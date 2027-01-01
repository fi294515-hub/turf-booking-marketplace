"use client";

import { CheckCircle2, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

interface AdminMfaClientProps {
  adminEmail: string;
  nextPath: string;
  isReauthMode: boolean;
  initialAal: "aal1" | "aal2" | null;
  initialHasFactor: boolean;
  recentAuthFresh: boolean;
  recentAuthMaxAgeMinutes: number;
}

export function AdminMfaClient({
  adminEmail,
  nextPath,
  isReauthMode,
  initialAal,
  initialHasFactor,
  recentAuthFresh,
  recentAuthMaxAgeMinutes,
}: AdminMfaClientProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [isEnrolling, setIsEnrolling] = useState(!initialHasFactor);
  const [code, setCode] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadMfaFactor() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: factorsData, error: listError } =
          await supabase.auth.mfa.listFactors();

        if (cancelled) return;
        if (listError) {
          setError(listError.message);
          return;
        }

        const verifiedTotp = (factorsData?.totp ?? []).find(
          (f) => f.status === "verified",
        );

        if (verifiedTotp) {
          setFactorId(verifiedTotp.id);
          setIsEnrolling(false);
          return;
        }

        for (const unverified of (factorsData?.totp ?? []).filter(
          (f) => f.status !== "verified",
        )) {
          await supabase.auth.mfa.unenroll({ factorId: unverified.id });
        }

        const { data: enrolled, error: enrollError } =
          await supabase.auth.mfa.enroll({
            factorType: "totp",
            friendlyName: `TurfBD Admin (${adminEmail})`,
          });

        if (cancelled) return;
        if (enrollError || !enrolled) {
          setError(
            enrollError?.message ??
              "Failed to initialize authenticator app enrollment.",
          );
          return;
        }

        setFactorId(enrolled.id);
        setQrCode(enrolled.totp.qr_code);
        setManualSecret(enrolled.totp.secret);
        setIsEnrolling(true);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to initialize MFA.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadMfaFactor();
    return () => {
      cancelled = true;
    };
  }, [adminEmail]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;

    const cleanCode = code.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleanCode)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify(
        {
          factorId,
          code: cleanCode,
        },
      );

      if (verifyError) {
        setError(verifyError.message);
        return;
      }

      setSuccess(
        isEnrolling
          ? "Authenticator app enrolled and verified (AAL2). Redirecting to Admin Control Panel..."
          : "Multi-factor authentication verified (AAL2). Redirecting...",
      );

      const safeNext =
        nextPath.startsWith("/admin") && !nextPath.startsWith("//")
          ? nextPath
          : "/admin";

      router.replace(safeNext);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "MFA verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-lime/40 bg-lime/10 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-lime">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Mandatory Admin MFA (AAL2)
        </div>
        <h1 className="font-display text-3xl font-black italic uppercase tracking-tight text-ink">
          {isEnrolling
            ? "Enroll Authenticator App"
            : isReauthMode
              ? "Step-Up Re-Authentication"
              : "Verify Admin MFA Code"}
        </h1>
        <p className="text-sm text-muted">
          {isEnrolling
            ? "Every TurfBD administrator must protect their account with a TOTP authenticator app (Google Authenticator, Authy, 1Password) before accessing the control panel."
            : isReauthMode
              ? `Sensitive governance and financial actions require MFA verification within the last ${recentAuthMaxAgeMinutes} minutes.`
              : `Signed in as ${adminEmail}. Enter the 6-digit code from your authenticator app to unlock the Administrator Control Panel.`}
        </p>
      </div>

      {initialAal === "aal2" && recentAuthFresh && !isReauthMode ? (
        <Alert variant="success" title="MFA Verified">
          Your session is already verified at AAL2.{" "}
          <button
            type="button"
            onClick={() => router.replace("/admin")}
            className="font-bold underline"
          >
            Continue to Admin Dashboard →
          </button>
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="error" title="Verification Error">
          {error}
        </Alert>
      ) : null}

      {success ? (
        <Alert variant="success" title="Verified">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {success}
          </span>
        </Alert>
      ) : null}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Preparing authenticator challenge...
        </div>
      ) : (
        <form onSubmit={(e) => void handleVerify(e)} className="space-y-5">
          {isEnrolling && qrCode ? (
            <div className="space-y-3 rounded-xl border border-line bg-paper p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-accent">
                Step 1 — Scan QR Code in Authenticator App
              </p>
              <div className="flex justify-center rounded-lg bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrCode}
                  alt="TOTP Authenticator QR Code"
                  className="h-44 w-44"
                />
              </div>
              {manualSecret ? (
                <div className="space-y-1 text-xs">
                  <p className="text-muted">Or enter setup key manually:</p>
                  <code className="block break-all rounded-md border border-control bg-surface px-3 py-2 font-mono text-xs text-lime select-all">
                    {manualSecret}
                  </code>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2">
            <label
              htmlFor="admin-mfa-code"
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink"
            >
              <KeyRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {isEnrolling
                ? "Step 2 — Enter 6-Digit Verification Code"
                : "6-Digit Authenticator Code"}
            </label>
            <input
              id="admin-mfa-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="min-h-12 w-full rounded-lg border border-control bg-paper px-4 text-center font-mono text-xl font-bold tracking-[0.35em] text-ink placeholder:text-control focus:border-accent focus:outline-none"
            />
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={submitting || code.length !== 6 || !factorId}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Verifying code...
              </>
            ) : isEnrolling ? (
              "Activate Admin MFA & Continue"
            ) : (
              "Verify & Unlock Admin Session"
            )}
          </Button>
        </form>
      )}
    </div>
  );
}
