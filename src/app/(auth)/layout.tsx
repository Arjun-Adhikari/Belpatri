import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in — Belpatri",
  description: "Sign in to manage your Belpatri trader account.",
};

/**
 * Route group layout for Clerk's hosted pages. The root layout supplies
 * `<ClerkProvider>`; this only centres the card and provides breathing room.
 * The pages themselves wrap Clerk's browser-rendered form in `<Suspense>`,
 * which Cache Components requires.
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[70vh] w-full items-center justify-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
