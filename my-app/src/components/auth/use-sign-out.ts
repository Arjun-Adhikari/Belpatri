"use client";

import { useClerk } from "@clerk/nextjs";
import { useCallback } from "react";

/**
 * The only place the account UI learns how to end a session. Keeping the Clerk
 * call here means `AccountMenuScreen` never imports `@clerk/nextjs`.
 */
export function useSignOut(): () => Promise<void> {
  const { signOut } = useClerk();

  return useCallback(async () => {
    await signOut({ redirectUrl: "/" });
  }, [signOut]);
}
