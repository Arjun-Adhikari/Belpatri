"use client";

import { Loader2, LogIn, RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { AccountMenuScreen } from "@/components/account/account-menu-screen";
import { useAuthState } from "@/components/auth/use-auth-state";
import { useSignOut } from "@/components/auth/use-sign-out";
import { Button } from "@/components/ui/button";
import { ApiError, useApiClient } from "@/lib/api-client";

type Role = "customer" | "seller" | "admin";

type SellerProfile = {
  id: string;
  name: string;
  verificationStatus: "pending" | "verified" | "rejected";
  type?: string;
};

type AccountSummary = {
  user: { id: string; email: string | null; name: string | null; role: Role };
  seller: {
    isSeller: boolean;
    types: Array<"farmer" | "vendor">;
    farmer: SellerProfile | null;
    vendor: SellerProfile | null;
  };
};

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; summary: AccountSummary };

const ROLE_LABEL: Record<Role, string> = {
  customer: "Buyer",
  seller: "Seller",
  admin: "Admin",
};

function displayName(email: string | null, name: string | null): string {
  if (name?.trim()) return name.trim();
  if (!email) return "Belpatri member";
  const local = email.split("@")[0] ?? email;
  return local
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function sellerSummary(summary: AccountSummary) {
  const { farmer, vendor } = summary.seller;
  const primary = farmer ?? vendor;
  const profiles = [farmer, vendor].filter(
    (profile): profile is SellerProfile => profile !== null,
  );
  const verified = profiles.some(
    (profile) => profile.verificationStatus === "verified",
  );
  const profileCount = summary.seller.types.length;

  return {
    company: primary?.name ?? "No seller profile yet",
    licence: primary
      ? `${primary.verificationStatus} seller${profileCount > 1 ? " · both profiles" : ""}`
      : "Not a seller yet",
    verified,
  };
}

export function AccountView() {
  const apiFetch = useApiClient();
  const { loaded, signedIn } = useAuthState();
  const signOut = useSignOut();
  const [state, setState] = useState<State>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);

  // Keep the latest client in a ref so a new function identity cannot re-trigger
  // the fetch effect and loop.
  const apiFetchRef = useRef(apiFetch);
  useEffect(() => {
    apiFetchRef.current = apiFetch;
  }, [apiFetch]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the manual retry trigger.
  useEffect(() => {
    if (!loaded || !signedIn) {
      return;
    }

    let cancelled = false;
    setState({ status: "loading" });

    apiFetchRef
      .current<AccountSummary>("/api/v1/account/summary")
      .then((summary) => {
        if (!cancelled) setState({ status: "ready", summary });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof ApiError
            ? `${error.message} (${error.status})`
            : "Could not reach the Belpatri API.";
        setState({ status: "error", message });
      });

    return () => {
      cancelled = true;
    };
  }, [loaded, signedIn, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  if (!loaded || state.status === "idle" || state.status === "loading") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-3 text-slate-500">
        <Loader2 className="size-5 animate-spin text-green-700" />
        <span className="text-sm font-medium">Loading your account…</span>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-slate-900">
          Sign in to continue
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Your Belpatri account is protected. Sign in to view seller status and
          preferences.
        </p>
        <Button className="mt-5 rounded-xl" render={<Link href="/sign-in" />}>
          <LogIn className="size-4" />
          Sign in
        </Button>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-16">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
          <div className="flex items-center gap-2 font-semibold">
            <TriangleAlert className="size-5" />
            Account unavailable
          </div>
          <p className="mt-2 text-sm leading-relaxed">{state.message}</p>
          <div className="mt-4 flex gap-2">
            <Button
              variant="outline"
              className="rounded-xl border-amber-300 bg-white"
              onClick={retry}
            >
              <RefreshCw className="size-4" />
              Try again
            </Button>
            <Button
              variant="ghost"
              className="rounded-xl"
              onClick={() => void signOut()}
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const { summary } = state;
  const seller = sellerSummary(summary);

  return (
    <AccountMenuScreen
      name={displayName(summary.user.email, summary.user.name)}
      company={seller.company}
      phone={summary.user.email ?? "No email on file"}
      traderId={summary.user.id.slice(0, 8)}
      licence={seller.licence}
      avatar="/images/farmer.jpg"
      verified={seller.verified}
      onLogout={signOut}
      notice={
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-500">
          <span className="font-semibold text-slate-700">
            Live identity · {ROLE_LABEL[summary.user.role]}
            {summary.seller.isSeller
              ? ` · ${summary.seller.types.join(" + ")}`
              : ""}
          </span>
          <br />
          Notifications, preferences and payout sections below are still
          prototype data.
        </div>
      }
    />
  );
}
