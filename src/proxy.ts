import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import type { Database } from "@/types/database";
import type { AccountStatus, UserRole } from "@/types/domain";

const AUTH_ENTRY_PATHS = new Set([
  "/login",
  "/register",
  "/owner-login",
  "/admin-login",
]);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isProtectedPath(pathname: string): "customer" | "owner" | "admin" | null {
  if (pathname === "/account" || pathname.startsWith("/account/")) return "customer";
  if (pathname === "/owner" || pathname.startsWith("/owner/")) return "owner";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "admin";
  return null;
}

function loginPathForPortal(portal: "customer" | "owner" | "admin"): string {
  switch (portal) {
    case "owner":
      return "/owner-login";
    case "admin":
      return "/admin-login";
    default:
      return "/login";
  }
}

function isSameOriginMutation(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    // Non-browser API clients or same-origin requests without Origin header
    return true;
  }

  let originHost: string;
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const requestHost = (
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    request.nextUrl.host
  )
    .split(",")[0]
    ?.trim()
    .toLowerCase();

  if (requestHost && originHost === requestHost) {
    return true;
  }

  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (configuredAppUrl) {
    try {
      if (new URL(configuredAppUrl).host.toLowerCase() === originHost) {
        return true;
      }
    } catch {
      // Ignore invalid env value
    }
  }

  return false;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Defense-in-depth CSRF Origin verification for state-changing API mutations
  if (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/schedules/") &&
    MUTATING_METHODS.has(request.method) &&
    !isSameOriginMutation(request)
  ) {
    return NextResponse.json(
      {
        error: {
          code: "FORBIDDEN",
          message: "Cross-origin state-changing API requests are not permitted.",
        },
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const requiredPortal = isProtectedPath(pathname);
  const isAuthEntry = AUTH_ENTRY_PATHS.has(pathname);

  // Fast-path public traffic that carries no Supabase session cookies and does
  // not enter a protected portal or auth-entry page, avoiding unnecessary Auth
  // network round-trips under high public browsing / search concurrency.
  const isPublicReadApi =
    request.method === "GET" &&
    (pathname === "/api/ready" ||
      pathname === "/api/turfs" ||
      pathname.startsWith("/api/turfs/"));

  if (isPublicReadApi) {
    return NextResponse.next();
  }

  // Fast-path all non-protected, non-auth-entry public routes (/, /turfs, /turfs/[slug],
  // policy pages, public APIs). These pages do not redirect based on auth state and their
  // own Server Components resolve optional user session cleanly via React.cache().
  if (!requiredPortal && !isAuthEntry && pathname !== "/suspended") {
    return NextResponse.next();
  }

  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));

  if (!hasSupabaseCookie) {
    if (requiredPortal) {
      const loginUrl = new URL(loginPathForPortal(requiredPortal), request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    if (requiredPortal) {
      const loginUrl = new URL(loginPathForPortal(requiredPortal), request.url);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Cryptographically verify JWT locally via JWKS (getClaims) without blocking on a
  // remote Supabase Auth HTTP round-trip; refreshes expired access tokens automatically.
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const userId =
    !claimsError && typeof claimsData?.claims?.sub === "string"
      ? claimsData.claims.sub
      : null;

  if (!userId) {
    if (requiredPortal) {
      const loginUrl = new URL(loginPathForPortal(requiredPortal), request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  const { data: profile } = await supabase
    .from("users")
    .select("role, status")
    .eq("id", userId)
    .maybeSingle();

  const role = (profile?.role ?? "customer") as UserRole;
  const status = (profile?.status ?? "active") as AccountStatus;

  if (status === "suspended") {
    if (pathname !== "/suspended") {
      return NextResponse.redirect(new URL("/suspended", request.url));
    }
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  if (pathname === "/suspended") {
    return NextResponse.redirect(
      new URL(ROLE_DASHBOARD_ROUTES[role], request.url),
    );
  }

  if (isAuthEntry) {
    return NextResponse.redirect(
      new URL(ROLE_DASHBOARD_ROUTES[role], request.url),
    );
  }

  if (requiredPortal) {
    const allowed =
      (requiredPortal === "customer" && (role === "customer" || role === "admin")) ||
      (requiredPortal === "owner" && role === "owner") ||
      (requiredPortal === "admin" && role === "admin");

    if (!allowed) {
      const redirectUrl = new URL(ROLE_DASHBOARD_ROUTES[role], request.url);
      redirectUrl.searchParams.set("notice", "unauthorized_area");
      return NextResponse.redirect(redirectUrl);
    }

    response.headers.set("Cache-Control", "private, no-store");
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|_vercel/|favicon.ico|api/health|api/schedules/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
