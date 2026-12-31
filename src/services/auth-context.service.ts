import "server-only";

import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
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

/**
 * Resolves the authoritative user profile and role from Supabase Auth (`getUser()`)
 * paired with `public.users`. Never trusts client headers or JWT `user_metadata`.
 */
export async function getCurrentUserContext(): Promise<AuthenticatedUserContext | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("id, email, full_name, phone, role, status")
    .eq("id", user.id)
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
}

/**
 * Enforces authentication, active account status, and role authorization on the server.
 */
export async function requireRole(
  allowedRoles: readonly UserRole[],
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

  return user;
}

/**
 * Enforces an active authenticated user session across any role.
 */
export async function requireAuth(): Promise<AuthenticatedUserContext> {
  return requireRole(["customer", "owner", "admin"]);
}
