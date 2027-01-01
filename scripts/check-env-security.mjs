/**
 * Static Security & Service-Role Boundary Guard
 * Ensures SUPABASE_SERVICE_ROLE_KEY and privileged admin clients can never
 * leak into client bundles or NEXT_PUBLIC_* environment variables.
 *
 * Usage: node scripts/check-env-security.mjs
 */

import fs from "node:fs";
import path from "node:path";

const SRC_DIR = path.resolve(process.cwd(), "src");
const VIOLATIONS = [];

const ALLOWED_SERVICE_ROLE_FILES = new Set([
  "src/lib/config/env.server.ts",
  "src/lib/supabase/admin.ts",
  "src/lib/security/rate-limit.ts",
]);

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      inspectFile(fullPath);
    }
  }
}

function inspectFile(fullPath) {
  const rel = path.relative(process.cwd(), fullPath).replaceAll("\\", "/");
  const content = fs.readFileSync(fullPath, "utf8");
  const firstLines = content.split(/\r?\n/).slice(0, 5).join("\n");
  const isClientFile = /["']use client["']/.test(firstLines);

  if (/NEXT_PUBLIC_[A-Z0-9_]*SERVICE_ROLE/i.test(content)) {
    VIOLATIONS.push(
      `${rel}: References a NEXT_PUBLIC_* variable containing SERVICE_ROLE (browser secret leak risk).`,
    );
  }

  if (isClientFile) {
    if (/SUPABASE_SERVICE_ROLE_KEY/.test(content)) {
      VIOLATIONS.push(
        `${rel}: Client component references SUPABASE_SERVICE_ROLE_KEY.`,
      );
    }
    if (/createSupabaseAdminClient|assertSupabaseAdminConfigured/.test(content)) {
      VIOLATIONS.push(
        `${rel}: Client component imports or calls privileged Supabase admin helper.`,
      );
    }
    if (/@\/lib\/supabase\/admin/.test(content)) {
      VIOLATIONS.push(
        `${rel}: Client component imports @/lib/supabase/admin.`,
      );
    }
    if (/@\/lib\/config\/env\.server/.test(content)) {
      VIOLATIONS.push(
        `${rel}: Client component imports server-only env module.`,
      );
    }
  } else {
    // Prevent ad-hoc `process.env.SUPABASE_SERVICE_ROLE_KEY` conditional fallbacks outside core server config
    if (
      /process\.env\.SUPABASE_SERVICE_ROLE_KEY/.test(content) &&
      !ALLOWED_SERVICE_ROLE_FILES.has(rel)
    ) {
      VIOLATIONS.push(
        `${rel}: Directly reads process.env.SUPABASE_SERVICE_ROLE_KEY instead of calling createSupabaseAdminClient() / assertSupabaseAdminConfigured() (fail-closed policy).`,
      );
    }
  }
}

walk(SRC_DIR);

if (VIOLATIONS.length > 0) {
  console.error("SECURITY BOUNDARY CHECK FAILED:");
  for (const v of VIOLATIONS) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log(
  "Security boundary check passed: SUPABASE_SERVICE_ROLE_KEY is isolated to server-only modules with fail-closed access.",
);
