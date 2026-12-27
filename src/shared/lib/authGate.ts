// src/shared/lib/authGate.ts
// Single-user login gate — pure helpers, no Auth.js imports (testable).

/**
 * Parse ALLOWED_EMAIL into a normalized list.
 * Accepts a comma-separated list; trims and lowercases each entry.
 */
export function parseAllowedEmails(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

/**
 * Decide whether an email may sign in.
 *
 * Fails closed: when the allow-list is empty, nobody is let in, so a
 * missing ALLOWED_EMAIL can never open the app to every Google account.
 */
export function isEmailAllowed(
  email: string | null | undefined,
  allowedEmails: readonly string[],
): boolean {
  if (!email || allowedEmails.length === 0) return false;
  return allowedEmails.includes(email.trim().toLowerCase());
}
