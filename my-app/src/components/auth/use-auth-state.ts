"use client";

import { useAuth } from "@clerk/nextjs";

/**
 * Provider-neutral view of the session for feature code. Keeps `@clerk/nextjs`
 * out of every component that merely needs to know "can I fetch yet?".
 */
export function useAuthState(): { loaded: boolean; signedIn: boolean } {
  const { isLoaded, isSignedIn } = useAuth();
  return { loaded: isLoaded, signedIn: Boolean(isSignedIn) };
}
