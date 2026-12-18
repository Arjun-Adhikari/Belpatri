import "server-only";

import { auth } from "@clerk/nextjs/server";

/**
 * Provider-neutral server-side session view for route components. Keeps
 * `@clerk/nextjs/server` behind the auth adapter, mirroring `useAuthState`.
 */
export async function getServerAuthState(): Promise<{ signedIn: boolean }> {
  const { userId } = await auth();
  return { signedIn: Boolean(userId) };
}
