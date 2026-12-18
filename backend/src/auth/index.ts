import { env } from "../env.ts";
import type { AuthProvider } from "./types.ts";

let cached: AuthProvider | undefined;

/**
 * Selects the enabled identity provider. This is the only place that decides
 * which implementation runs; adding Cognito means adding a branch here.
 */
export async function getAuthProvider(): Promise<AuthProvider> {
  if (cached) {
    return cached;
  }

  if (env.authMode === "clerk") {
    const { createClerkAuthProvider } = await import("./clerk-provider.ts");
    cached = createClerkAuthProvider();
  } else {
    const { devAuthProvider } = await import("./dev-provider.ts");
    cached = devAuthProvider;
  }

  return cached;
}
