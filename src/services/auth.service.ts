import "server-only";

import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getServerEnv } from "@/lib/config/env.server";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  mapPostgresError,
} from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  CustomerRegisterInput,
  InviteOwnerInput,
  LoginInput,
  SuspendUserInput,
} from "@/lib/validators/auth";
import { recordAuditLog } from "@/services/audit.service";
import {
  getAdminSecurityState,
  requireRecentAdminAuth,
} from "@/services/auth-context.service";
import { notifyUserExternally } from "@/services/notification.service";
import type { UserRole } from "@/types/domain";

export async function registerCustomer(input: CustomerRegisterInput) {
  const supabase = await createSupabaseServerClient();
  const env = getServerEnv();

  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: `${env.NEXT_PUBLIC_APP_URL}/auth/callback?next=/account`,
      data: {
        full_name: input.fullName,
        phone: input.phone,
      },
    },
  });

  if (error) {
    if (error.message.toLowerCase().includes("already registered")) {
      throw new ConflictError(
        "An account with this email already exists. Please sign in instead.",
      );
    }
    throw new ValidationError(error.message);
  }

  // Supabase returns an empty identities array when email enumeration protection hides an existing account
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new ConflictError(
      "An account with this email already exists. Please sign in or reset your password.",
    );
  }

  if (data.user?.id) {
    void notifyUserExternally({
      userId: data.user.id,
      subject: "Welcome to TurfBD Marketplace",
      body: `Hi ${input.fullName}, your TurfBD Marketplace account is ready. Browse verified football arenas across Bangladesh and book your next match!`,
    });
  }

  return {
    userId: data.user?.id ?? null,
    email: input.email,
    requiresEmailVerification: !data.session,
    redirectTo: data.session ? "/account" : "/verify-email",
  };
}

export async function signInWithPortalCheck(input: LoginInput) {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error || !data.user) {
    const message = error?.message.toLowerCase() ?? "";
    if (message.includes("email not confirmed")) {
      throw new ForbiddenError(
        "Please verify your email address before signing in. Check your inbox for the verification link.",
      );
    }
    throw new UnauthorizedError("Invalid email or password.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("id, email, full_name, role, status, suspended_reason")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    throw new ForbiddenError(
      "Your account profile could not be loaded. Please contact support.",
    );
  }

  if (profile.status === "suspended") {
    await supabase.auth.signOut();
    throw new ForbiddenError(
      "Your account has been suspended. Please contact platform support.",
    );
  }

  const role = profile.role as UserRole;

  if (input.portal === "owner" && role !== "owner") {
    await supabase.auth.signOut();
    throw new ForbiddenError(
      "This portal is restricted to verified turf owners. Please use the appropriate sign-in page.",
    );
  }

  if (input.portal === "admin" && role !== "admin") {
    await supabase.auth.signOut();
    throw new ForbiddenError(
      "Administrator credentials are required to access the control panel.",
    );
  }

  let redirectTo: string = ROLE_DASHBOARD_ROUTES[role];
  if (role === "admin") {
    const sec = await getAdminSecurityState();
    if (sec.mfaRequired && sec.aal !== "aal2") {
      redirectTo = "/admin/mfa";
    }
  }

  return {
    userId: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role,
    redirectTo,
  };
}

export async function signOutCurrentUser(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new ValidationError("Unable to complete sign out cleanly.");
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const env = getServerEnv();

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${env.NEXT_PUBLIC_APP_URL}/auth/callback?next=/reset-password`,
  });

  // Intentionally avoid exposing whether an email exists; only surface rate-limit errors
  if (error && error.status === 429) {
    throw new ValidationError(
      "Too many reset requests. Please wait a few minutes before trying again.",
    );
  }
}

export async function completePasswordReset(newPassword: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new UnauthorizedError(
      "Your password reset link is invalid or has expired. Please request a new one.",
    );
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    throw new ValidationError(error.message);
  }
}

/**
 * Admin-only: Creates and securely invites a new turf owner via Supabase Auth Admin API,
 * assigns role = 'owner' in public.users, creates owner_profiles, and logs an audit entry.
 */
export async function inviteOwnerAccount(input: InviteOwnerInput) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();
  const env = getServerEnv();

  const { data: inviteData, error: inviteError } =
    await adminClient.auth.admin.inviteUserByEmail(input.email, {
      redirectTo: `${env.NEXT_PUBLIC_APP_URL}/auth/callback?next=/reset-password`,
      data: {
        full_name: input.fullName,
        phone: input.businessPhone,
      },
    });

  if (inviteError || !inviteData.user) {
    throw new ValidationError(
      inviteError?.message || "Failed to send owner invitation.",
    );
  }

  const ownerUserId = inviteData.user.id;

  const { error: userUpsertError } = await adminClient.from("users").upsert(
    {
      id: ownerUserId,
      email: input.email,
      full_name: input.fullName,
      phone: input.businessPhone,
      role: "owner",
      status: "active",
    },
    { onConflict: "id" },
  );

  if (userUpsertError) {
    throw mapPostgresError(userUpsertError);
  }

  const { error: profileUpsertError } = await adminClient
    .from("owner_profiles")
    .upsert(
      {
        user_id: ownerUserId,
        business_name: input.businessName,
        business_phone: input.businessPhone,
        business_address: input.businessAddress ?? null,
        city: input.city,
        verification_status: "pending",
        invited_by: admin.id,
        invited_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );

  if (profileUpsertError) {
    throw mapPostgresError(profileUpsertError);
  }

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "owner.invited",
    entityType: "users",
    entityId: ownerUserId,
    afterState: {
      email: input.email,
      businessName: input.businessName,
      city: input.city,
      role: "owner",
    },
    reason: "Administrator invited turf owner account",
  });

  return {
    ownerId: ownerUserId,
    email: input.email,
    businessName: input.businessName,
  };
}

/**
 * Admin-only: Suspends or reactivates a customer/owner account and syncs Supabase Auth ban status
 * so suspended users cannot refresh sessions or access restricted routes.
 */
export async function setUserSuspensionStatus(input: SuspendUserInput) {
  const admin = await requireRecentAdminAuth();

  if (input.userId === admin.id) {
    throw new ValidationError("Administrators cannot suspend their own account.");
  }

  const adminClient = createSupabaseAdminClient();
  const { data: target, error: targetError } = await adminClient
    .from("users")
    .select("id, email, role, status")
    .eq("id", input.userId)
    .maybeSingle();

  if (targetError) {
    throw mapPostgresError(targetError);
  }

  if (!target) {
    throw new NotFoundError("Target user account was not found.");
  }

  if (target.role === "admin") {
    throw new ForbiddenError(
      "Administrator accounts cannot be suspended from this endpoint.",
    );
  }

  const isSuspending = input.action === "suspend";
  const nextStatus = isSuspending ? "suspended" : "active";

  const { error: authUpdateError } =
    await adminClient.auth.admin.updateUserById(target.id, {
      ban_duration: isSuspending ? "876000h" : "none",
    });

  if (authUpdateError) {
    throw new ValidationError(
      `Failed to update authentication session lock: ${authUpdateError.message}`,
    );
  }

  const { error: dbUpdateError } = await adminClient
    .from("users")
    .update({
      status: nextStatus,
      suspended_at: isSuspending ? new Date().toISOString() : null,
      suspended_reason: isSuspending ? (input.reason ?? null) : null,
    })
    .eq("id", target.id);

  if (dbUpdateError) {
    throw mapPostgresError(dbUpdateError);
  }

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: isSuspending ? "user.suspended" : "user.reactivated",
    entityType: "users",
    entityId: target.id,
    beforeState: { status: target.status },
    afterState: { status: nextStatus },
    reason: input.reason ?? (isSuspending ? "Suspended by administrator" : "Reactivated by administrator"),
  });

  return {
    userId: target.id,
    email: target.email,
    status: nextStatus,
  };
}
