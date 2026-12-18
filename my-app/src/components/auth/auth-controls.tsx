"use client";

import { Show, UserButton } from "@clerk/nextjs";
import { LogIn } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/**
 * The header's only Clerk-aware element. Feature components and pages never
 * import `@clerk/nextjs`; they compose this instead.
 */
export function AuthControls() {
  return (
    <>
      <Show when="signed-out">
        <Button
          variant="outline"
          className="h-10 rounded-full border-green-200 bg-green-50/50 text-[13px] font-semibold text-green-800 hover:bg-green-100"
          render={<Link href="/sign-in" />}
        >
          <LogIn className="size-4 text-green-700" />
          <span className="hidden sm:inline">Sign in</span>
        </Button>
      </Show>

      <Show when="signed-in">
        <Link
          href="/account"
          className="hidden text-[13px] font-semibold text-slate-700 transition hover:text-green-800 md:inline-flex"
        >
          My account
        </Link>
        <Link
          href="/seller/listings"
          className="hidden text-[13px] font-semibold text-slate-700 transition hover:text-green-800 md:inline-flex"
        >
          My listings
        </Link>
        <UserButton />
      </Show>
    </>
  );
}
