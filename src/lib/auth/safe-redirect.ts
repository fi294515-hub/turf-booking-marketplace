/**
 * Validates that a redirect target is a safe relative internal path,
 * preventing open-redirect vulnerabilities (e.g. `//evil.com` or `https://evil.com`).
 */
export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback: string,
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\n") ||
    trimmed.includes("\r")
  ) {
    return fallback;
  }
  return trimmed;
}
