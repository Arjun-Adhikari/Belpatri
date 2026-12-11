import { clerkClient, getAuth } from "@clerk/express";
import type { AuthIdentity, AuthProvider } from "./types.ts";

type SessionClaims = {
  email?: unknown;
  name?: unknown;
  fullName?: unknown;
};

function primaryEmail(user: Awaited<ReturnType<typeof clerkClient.users.getUser>>): string | null {
  const primary = user.emailAddresses.find((entry) => entry.id === user.primaryEmailAddressId);
  return primary?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? null;
}

function firstName(user: Awaited<ReturnType<typeof clerkClient.users.getUser>>): string | null {
  const joined = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return joined || user.username || null;
}

/**
 * Clerk implementation of the identity boundary. Nothing outside this file (and
 * the webhook adapter) imports `@clerk/express`.
 */
export function createClerkAuthProvider(): AuthProvider {
  return {
    name: "clerk",
    async identify(req): Promise<AuthIdentity | null> {
      const auth = getAuth(req);
      if (!auth.isAuthenticated || !auth.userId) {
        return null;
      }

      const claims = (auth.sessionClaims ?? {}) as SessionClaims;
      let email = typeof claims.email === "string" ? claims.email : null;
      let name =
        typeof claims.name === "string"
          ? claims.name
          : typeof claims.fullName === "string"
            ? claims.fullName
            : null;

      // Clerk's default session token carries no profile claims. Fill the gap
      // once from the Backend API (covers webhook latency on first request).
      if (email === null || name === null) {
        const user = await clerkClient.users.getUser(auth.userId);
        email ??= primaryEmail(user);
        name ??= firstName(user);
      }

      return { provider: "clerk", subject: auth.userId, email, name };
    },
  };
}
