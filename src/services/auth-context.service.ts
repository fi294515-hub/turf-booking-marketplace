import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AccountStatus, UserRole } from "@/types/domain";

export interface AuthenticatedUserContext {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  status: AccountStatus;
}

export interface AdminSecurityState {
  mfaRequired: boolean;
  aal: "aal1" | "aal2" | null;
  nextLevel: "aal1" | "aal2" | null;
  hasVerifiedTotpFactor: boolean;
  lastAuthAtIso: string | null;
  recentAuthFresh: boolean;
  recentAuthMaxAgeMinutes: number;
  requireTwoPersonApproval: boolean;
}

const DEFAULT_ADMIN_SECURITY_POLICY = {
  requireMfa: true,
  recentAuthMaxAgeMinutes: 15,
  requireTwoPersonApproval: true,
};

async function getAdminSecurityPolicy() {
  try {
    const adminClient = createSupabaseAdminClient();
    const { data } = await adminClient
      .from("platform_settings")
      .select("value")
      .eq("key", "admin_security_policy")
      .maybeSingle();

    const raw = (data?.value ?? {}) as Partial<
      typeof DEFAULT_ADMIN_SECURITY_POLICY
    >;

    return {
      requireMfa:
        typeof raw.requireMfa === "boolean"
          ? raw.requireMfa
          : DEFAULT_ADMIN_SECURITY_POLICY.requireMfa,
      recentAuthMaxAgeMinutes:
        typeof raw.recentAuthMaxAgeMinutes === "number" &&
        raw.recentAuthMaxAgeMinutes >= 1 &&
        raw.recentAuthMaxAgeMinutes <= 120
          ? raw.recentAuthMaxAgeMinutes
          : DEFAULT_ADMIN_SECURITY_POLICY.recentAuthMaxAgeMinutes,
      requireTwoPersonApproval:
        typeof raw.requireTwoPersonApproval === "boolean"
          ? raw.requireTwoPersonApproval
          : DEFAULT_ADMIN_SECURITY_POLICY.requireTwoPersonApproval,
    };
  } catch {
    // Fail closed to strict security defaults if policy row cannot be read
    return DEFAULT_ADMIN_SECURITY_POLICY;
  }
}

/**
 * Resolves the authoritative user profile and role from Supabase Auth (`getUser()`)
 * paired with `public.users`. Never trusts client headers or JWT `user_metadata`.
 *
 * Deduplicated per request via `React.cache`, and fast-returns `null` when no
 * Supabase auth cookies are present so anonymous traffic never hits Supabase Auth.
 */
export const getCurrentUserContext = cache(
  async (): Promise<AuthenticatedUserContext | null> => {
    await connection();
    const cookieStore = await cookies();
    const hasSupabaseCookie = cookieStore
      .getAll()
      .some((c) => c.name.startsWith("sb-"));

    if (!hasSupabaseCookie) {
      return null;
    }

    const supabase = await createSupabaseServerClient();
    const { data: claimsData, error: claimsError } =
      await supabase.auth.getClaims();

    const userId =
      !claimsError && typeof claimsData?.claims?.sub === "string"
        ? claimsData.claims.sub
        : null;

    if (!userId) {
      return null;
    }

    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("id, email, full_name, phone, role, status")
      .eq("id", userId)
      .maybeSingle();

    if (profileError || !profile) {
      return null;
    }

    return {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      phone: profile.phone,
      role: profile.role as UserRole,
      status: profile.status as AccountStatus,
    };
  },
);

/**
 * Evaluates the signed-in administrator's MFA assurance level (AAL2) and
 * cryptographically signed `amr` timestamp freshness from Supabase Auth.
 */
export async function getAdminSecurityState(): Promise<AdminSecurityState> {
  const supabase = await createSupabaseServerClient();
  const [policy, aalRes, factorsRes] = await Promise.all([
    getAdminSecurityPolicy(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  const aal = (aalRes.data?.currentLevel ?? null) as "aal1" | "aal2" | null;
  const nextLevel = (aalRes.data?.nextLevel ?? null) as "aal1" | "aal2" | null;
  const amr = aalRes.data?.currentAuthenticationMethods ?? [];

  const totpFactors = factorsRes.data?.totp ?? [];
  const hasVerifiedTotpFactor = totpFactors.some(
    (factor) => factor.status === "verified",
  );

  // Use the most recent strong authentication method timestamp (`totp` or `password`)
  let latestAuthSec: number | null = null;
  for (const entry of amr) {
    if (
      typeof entry === "object" &&
      entry !== null &&
      (entry.method === "totp" || entry.method === "password") &&
      typeof entry.timestamp === "number"
    ) {
      if (latestAuthSec === null || entry.timestamp > latestAuthSec) {
        latestAuthSec = entry.timestamp;
      }
    }
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const recentAuthFresh =
    latestAuthSec !== null &&
    nowSec - latestAuthSec <= policy.recentAuthMaxAgeMinutes * 60;

  return {
    mfaRequired: policy.requireMfa,
    aal,
    nextLevel,
    hasVerifiedTotpFactor,
    lastAuthAtIso:
      latestAuthSec !== null
        ? new Date(latestAuthSec * 1000).toISOString()
        : null,
    recentAuthFresh,
    recentAuthMaxAgeMinutes: policy.recentAuthMaxAgeMinutes,
    requireTwoPersonApproval: policy.requireTwoPersonApproval,
  };
}

export interface RequireRoleOptions {
  /** Only set true for `/admin/mfa` enrollment/verification endpoints */
  allowUnverifiedMfa?: boolean;
  /** Require fresh step-up authentication within the configured window (default 15m) */
  requireRecentAuth?: boolean;
}

/**
 * Enforces authentication, active account status, role authorization, and
 * mandatory MFA (AAL2) for administrator operations on the server.
 */
export async function requireRole(
  allowedRoles: readonly UserRole[],
  options?: RequireRoleOptions,
): Promise<AuthenticatedUserContext> {
  const user = await getCurrentUserContext();

  if (!user) {
    throw new UnauthorizedError("Please sign in to continue.");
  }

  if (user.status === "suspended") {
    throw new ForbiddenError(
      "Your account is currently suspended. Contact platform support for assistance.",
    );
  }

  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError(
      "You do not have the required role to access this resource.",
    );
  }

  // Enforce mandatory Admin MFA (AAL2) unconditionally on every role-guarded
  // endpoint whenever an administrator accesses it (including shared-role routes).
  if (user.role === "admin") {
    const sec = await getAdminSecurityState();

    if (sec.mfaRequired && !options?.allowUnverifiedMfa && sec.aal !== "aal2") {
      throw new ForbiddenError(
        "Administrator multi-factor authentication (MFA) is required. Complete TOTP verification at /admin/mfa.",
        {
          reason: "MFA_REQUIRED",
          mfaUrl: "/admin/mfa",
          hasVerifiedTotpFactor: sec.hasVerifiedTotpFactor,
        },
      );
    }

    if (options?.requireRecentAuth && !sec.recentAuthFresh) {
      throw new ForbiddenError(
        `Recent authentication (within ${sec.recentAuthMaxAgeMinutes} minutes) is required for this sensitive operation. Re-verify your MFA code at /admin/mfa?mode=reauth.`,
        {
          reason: "REAUTH_REQUIRED",
          mfaUrl: "/admin/mfa?mode=reauth",
          maxAgeMinutes: sec.recentAuthMaxAgeMinutes,
        },
      );
    }
  }

  return user;
}

/**
 * Enforces an active admin session with verified MFA (AAL2) AND fresh step-up
 * authentication (default <= 15 minutes) for high-risk administrative actions.
 */
export async function requireRecentAdminAuth(): Promise<AuthenticatedUserContext> {
  return requireRole(["admin"], { requireRecentAuth: true });
}

/**
 * Page-level guard for `/admin/*` Server Components.
 * Redirects unauthenticated users to `/admin-login`, non-admins to their portal,
 * and admins without AAL2 MFA to `/admin/mfa?next=<currentPath>`.
 */
export async function requireAdminPageSession(
  currentPath: string,
): Promise<{ user: AuthenticatedUserContext; security: AdminSecurityState }> {
  const user = await getCurrentUserContext();

  if (!user) {
    redirect(`/admin-login?next=${encodeURIComponent(currentPath)}`);
  }
  if (user.status === "suspended") {
    redirect("/suspended");
  }
  if (user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  const security = await getAdminSecurityState();
  if (
    security.mfaRequired &&
    security.aal !== "aal2" &&
    currentPath !== "/admin/mfa"
  ) {
    redirect(`/admin/mfa?next=${encodeURIComponent(currentPath)}`);
  }

  return { user, security };
}

/**
 * Enforces an active authenticated user session across any role.
 */
export async function requireAuth(): Promise<AuthenticatedUserContext> {
  return requireRole(["customer", "owner", "admin"]);
}
