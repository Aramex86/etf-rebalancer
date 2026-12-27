// src/shared/lib/auth.ts
// Auth.js v5 configuration — server-only module.
// Google OAuth provider with a required single-user gate via ALLOWED_EMAIL.

import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isEmailAllowed, parseAllowedEmails } from "./authGate";

/**
 * Allowed emails for the single-user gate (comma-separated ALLOWED_EMAIL).
 * Required: if unset or empty, nobody can log in (fail closed).
 */
const ALLOWED_EMAILS = parseAllowedEmails(process.env.ALLOWED_EMAIL);

if (ALLOWED_EMAILS.length === 0) {
  console.error(
    "[auth] ALLOWED_EMAIL is not set — all sign-ins will be denied. " +
      "Set ALLOWED_EMAIL to your Google account email.",
  );
}

export const { auth, handlers, signIn, signOut } = NextAuth({
  trustHost: true,
  pages: {
    signIn: "/signin",
  },
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
  ],
  callbacks: {
    /**
     * Single-user gate: allow only emails listed in ALLOWED_EMAIL.
     * An empty list denies everyone.
     */
    signIn({ user }) {
      return isEmailAllowed(user.email, ALLOWED_EMAILS);
    },
    /**
     * Route protection: require authentication for all protected routes.
     * API routes are handled separately in their handlers.
     */
    authorized({ auth: session }) {
      return !!session?.user;
    },
    /**
     * Only include the email in the session token (needed for the gate check
     * and for displaying the user identity in the UI).
     */
    jwt({ token, profile }) {
      if (profile?.email) {
        token.email = profile.email;
      }
      return token;
    },
    session({ session, token }) {
      if (token.email) {
        session.user.email = token.email as string;
      }
      return session;
    },
  },
});
