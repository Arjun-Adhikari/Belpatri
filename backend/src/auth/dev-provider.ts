import type { AuthProvider } from "./types.ts";

/**
 * Local-only provider. Every request is authenticated as a fixed dev identity so
 * the full Next → Express → Postgres loop can be exercised before Clerk keys
 * exist. `env.ts` refuses to start with `AUTH_MODE=dev` when NODE_ENV=production.
 *
 * Override per request:
 *   x-dev-user: alice        (or "anonymous" to simulate a signed-out caller)
 *   x-dev-email: alice@example.com
 */
export const devAuthProvider: AuthProvider = {
  name: "dev",
  async identify(req) {
    const subject = req.header("x-dev-user") ?? "dev_user";
    if (subject === "anonymous") {
      return null;
    }
    return {
      provider: "dev",
      subject,
      email: req.header("x-dev-email") ?? "dev@belpatri.local",
      name: "Dev User",
    };
  },
};
