import { Suspense } from "react";

/** Placeholder shown while Clerk's browser-rendered form mounts. */
export function AuthFormFallback() {
  return (
    <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="h-7 w-40 animate-pulse rounded-md bg-slate-200" />
      <div className="mt-2 h-4 w-56 animate-pulse rounded-md bg-slate-100" />
      <div className="mt-6 h-10 w-full animate-pulse rounded-lg bg-slate-100" />
      <div className="mt-3 h-10 w-full animate-pulse rounded-lg bg-slate-100" />
      <div className="mt-6 h-10 w-full animate-pulse rounded-lg bg-green-100" />
    </div>
  );
}

export function AuthFormBoundary({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<AuthFormFallback />}>{children}</Suspense>;
}
