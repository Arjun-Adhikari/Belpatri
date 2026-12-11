import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/**
 * Opt-in protection: only these paths require a session. Everything else —
 * including the public catalog, `/products`, `/vendors` and `/cart` — stays
 * guest-accessible, so adding a new storefront page does not accidentally gate
 * it behind sign-in.
 *
 * NOTE: `createRouteMatcher()` is deprecated in @clerk/nextjs 7 and will be
 * removed in the next major. The replacement is `auth.protect()` inside each
 * protected server resource. This file is intentionally the only place that
 * enumerates protected paths; migrating means adding `await auth.protect()` to
 * those pages and deleting the matcher below.
 */
const isProtectedRoute = createRouteMatcher([
  "/checkout/:path*",
  "/account/:path*",
  "/orders/:path*",
  "/seller/:path*",
  "/admin/:path*",
]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static assets unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes.
    "/(api|trpc)(.*)",
    // Clerk's frontend API proxy path.
    "/__clerk/(.*)",
  ],
};
