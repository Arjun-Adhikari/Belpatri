# Belpatri

A pixel-faithful, **UI-first** recreation of the Belpatri agri-commercial marketplace. Built with
Next.js 16 (App Router), React 19, Tailwind CSS v4 and shadcn/ui on Base UI.

> **Status: real auth + API-backed catalogue and listing management.** The marketplace catalogue,
> storefronts and seller listings come from the Express/Postgres API on `:8080`. Cart, checkout
> and orders still use client/mock data (`src/lib/cart-store.ts`, `src/lib/data.ts`).

---

## Quick start

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Start the backend on `:8080` first (see
`../backend/README.md`); the catalogue pages fetch it server-side.

Requirements: **Node.js 20.9+**, **pnpm 10** (`packageManager` is pinned in `package.json`).

| Script | Description |
| --- | --- |
| `pnpm dev` | Start the dev server on port 3000 |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build |
| `pnpm exec tsc --noEmit` | Type-check the whole project |
| `pnpm exec biome lint src` | Lint with Biome (no `lint` script configured) |

---

## Authentication

Identity is provided by **Clerk** (Core 3, `@clerk/nextjs@7`). The app never talks to a database
directly; authenticated data comes from the Express API on `:8080` using a Bearer session token.

1. Copy the env template and paste your keys from the Clerk dashboard:
   ```powershell
   Copy-Item .env.example .env.local
   ```
2. Required variables:
   | Variable | Purpose |
   | --- | --- |
   | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
   | `CLERK_SECRET_KEY` | Clerk secret key |
   | `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `/sign-in` |
   | `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-up` |
   | `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | `/account` |
   | `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | `/account` |
   | `NEXT_PUBLIC_API_BASE_URL` | Express origin (`http://localhost:8080`) |
3. The backend must run with `AUTH_MODE=clerk` and matching secret keys, plus a webhook endpoint
   pointed at `/api/v1/webhooks/clerk`. See `../backend/docs/auth.md`.

Without real keys the app does not boot: `ClerkProvider` rejects the placeholder values.

**Route protection** lives in `src/proxy.ts` and is opt-in — `/checkout`, `/account`, `/orders`,
`/seller` and `/admin` require a session; the catalogue, product pages, storefronts and `/cart`
stay public.

**Provider boundary.** Clerk imports are confined to the adapter/integration files:
`src/proxy.ts`, `src/app/layout.tsx`, the `(auth)` sign-in/sign-up pages,
`src/components/auth/*`, `src/lib/api-client.ts` and `src/lib/server-auth.ts`. Feature components
consume `useAuthState()`, `getServerAuthState()`, `useApiClient()` and the auth controls instead.
Server components use `getServerAuthState()` (`src/lib/server-auth.ts`) so server-side session
checks stay behind one adapter.

The catalogue data layer (`src/lib/catalog.ts`) is marked `import "server-only"` and fetches the
public API without a session. The select-to-delete bar is shown from the server-confirmed
`signedIn` boolean; the upload action checks `useAuthState()` and redirects guests to sign-in.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16.4.5 — App Router, Turbopack, Cache Components |
| UI runtime | React 19.3 |
| Language | TypeScript 5 (strict) |
| Styling | Tailwind CSS v4 via `@tailwindcss/turbopack`, CSS variables in `src/app/globals.css` |
| Components | shadcn/ui primitives built on Base UI (`@base-ui/react`) |
| Icons | Lucide (`lucide-react`) |
| Fonts | Inter + Noto Sans Devanagari fallback |
| Extras | `sonner` (toasts), `zustand` (cart + listing draft stores) |

---

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Marketplace home. `?market=managed \| vendor \| farmer`, plus `?category=` and `?q=`. Fetches active listings from the API |
| `/products/[slug]` | Product detail from the API — gallery, lot specs, escrow, related lots |
| `/vendors/[slug]` | Single vendor storefront with category-filtered catalogue from the API |
| `/seller/listings` | Signed-in seller's listings: filter by status, edit, archive |
| `/cart` | Three isolated carts (Managed / Vendor / Farmer) in tabs |
| `/checkout` | Two-step dispatch checkout with order summary |
| `/checkout/success` | Order confirmation pass |
| `/orders` | Trade orders, dispatches and market cess statements (mock data) |
| `/orders/[id]` | Order timeline, live dispatch and gate pass (mock data) |
| `/account` | Signed-in account summary from the API plus profile tiles/login flow |
| `/sign-in`, `/sign-up` | Clerk hosted auth pages |
| `/vendors` | **Removed** — permanently redirects to `/?market=vendor` |
| fallbacks | `src/app/error.tsx`, `loading.tsx`, `not-found.tsx` provide route-level states |

### Marketplace modes

- **Managed** — aggregated lots sold by Belpatri.
- **Vendor Store** — `/?market=vendor` lists **only vendors**. Clicking a store opens
  `/vendors/[slug]`, where that vendor's own categories and lots are shown. Vendor carts are locked
  to a single vendor.
- **Farmer Direct** — farm-gate lots sold by individual farmers.

Carts are never mixed across marketplaces or sellers.

---

## What's implemented

**Catalogue and marketplace (API-backed)**
- Server-side catalogue loading in `src/lib/catalog.ts` (`server-only`) from `GET /api/v1/products`,
  `/products/:slug`, `/stores` and `/stores/:slug`, adapted to the UI `Product`/`Vendor` shapes.
- Category pills, search, sorting, responsive product grid; filters/search are sent to the API.
- 19 active seeded listings across grains, fruits, spices, greens, dairy and oilseeds, plus seeded
  vendor storefronts and the Belpatri managed desk.
- Product pages with escrow callouts, "In Stock" / "Out of Stock" status and related lots.
- Vendor storefront category filtering (`VendorCatalogue`) derived from that vendor's own lots.
- Product fields no longer include harvest batch or moisture; those were removed from the API and
  UI.

**Listing management (authenticated)**
- Upload panel on each market builds a client-side draft queue (`src/lib/listing-draft-store.ts`)
  per market/owner, then publishes the queue via `POST /api/v1/products/batch` (API limit 50
  items; 401 redirects to sign-in).
- Listing form loads verified owner choices from `GET /api/v1/listing-options`; managed listings
  belong to the Belpatri desk, vendor storefronts preselect/lock their store.
- `/seller/listings` loads the caller's listings from `GET /api/v1/seller/products`, supports
  status filters, `PATCH /api/v1/products/:id` edits (name, category, unit, price, stock, MOQ,
  shelf life, origin, status) and soft `DELETE /api/v1/products/:id` archive.
- **Select to delete** on the catalogue (`ListingActionsProvider` / `ListingActionsBar` in
  `src/components/marketplace/listing-actions.tsx`) for signed-in users: select cards, confirm
  permanent deletion, calls `POST /api/v1/products/batch-delete` in 50-id chunks. `deletedIds`
  and `missingIds` both clear local rows/cart snapshots/selections; only network/HTTP/401
  failures leave items selected. Archive is the single-row soft delete; batch delete is
  intentionally permanent.
- **Select to edit** on the same action bar: toggling edit mode shows a pencil on every visible
  card and disables the rest of the card until the mode is cancelled. Clicking a pencil opens one
  prefilled `ListingEditDialog` at a time (title, category, unit, price, available quantity, MOQ,
  description, shelf life, origin; market/owner/visibility stay read-only). Saving sends
  `PATCH /api/v1/products/:id`, updates the card immediately, shows a toast, refreshes server
  data, and keeps edit mode active so another listing can be edited. Edit and delete modes are
  mutually exclusive.
- Future ownership rules are documented in `docs/future/listing-ownership-permissions.md`;
  `deletableIds` support exists on the listing-actions provider but is not yet fed by the API.

**Cart, checkout and orders (client-side/mock)**
- Three isolated carts per marketplace, backed by a persisted Zustand store (`belpatri-cart-v1`) —
  quantities survive reloads.
- Server-safe hydration (`CartHydrator`): server HTML renders an empty cart, then localStorage is
  applied after mount.
- **Enforced in the store, not the UI:**
  - **Stock** — out-of-stock lots cannot be added; buy buttons render disabled.
  - **MOQ** — steppers clamp to the listing's minimum order quantity.
  - **Single seller** — vendor and farmer carts reject lots from a second seller, with a
    "Replace cart" toast action.
- Live cart badges in the desktop header and mobile tab bar.
- Belpatri facilitation fee (1.5 %) and cold-logistics handling, `cartTotals()` helper.
- Checkout with delivery details, payment responsibility and shareable escrow link; placing an
  order clears that marketplace's cart.
- Order list/detail with filters, dispatch progress and timeline from mock data.

**Account**
- Real Clerk sign-in state and `GET /api/v1/account/summary` (internal user id/role, seller
  capability and farmer/vendor profiles).
- Trader profile, trade credit, escrow holdings and profile tiles use mock data today.

**Navigation & layout**
- Sticky desktop header with search, orders, cart and account.
- Mobile top bar (menu sheet, logo, avatar) with a fixed 4-tab bottom bar: Home, Cart, Orders, Account.
- Full-width container layout, consistent card and radius language across pages.
- App Router fallbacks: error boundary with retry, loading skeleton, not-found page.

---

## Not implemented (by design)

- Server-side cart, checkout and order persistence — those remain client/mock; orders and account
  stats are not backed by API tables yet.
- Payments, escrow, invoices, notifications.
- Listing image upload (`imageUrl` stays null), profile onboarding/verification UI, verified-owner
  listing permissions, admin verification screens, category table.
- Live order badge counts and search/filter beyond the implemented API parameters.

---

## Project structure

```
src/
  app/                     # App Router routes + error/loading/not-found fallbacks
    page.tsx               # marketplace home (server auth + API catalogue)
    products/[slug]/
    vendors/[slug]/
    seller/listings/       # seller listing management
    cart/
    checkout/{page.tsx,success/}
    orders/{page.tsx,[id]/}
    account/
    (auth)/sign-in, sign-up
    layout.tsx             # fonts, providers, header/footer, mobile tab bar
    globals.css            # theme tokens
  components/
    account/               # account screen + tiles
    auth/                  # auth controls, useAuthState, useSignOut
    layout/                # header, mobile tab bar, footer, container, logo
    marketplace/           # catalogue, cards, listing actions/edit dialog, upload, checkout, orders
    seller/                # seller listings view
    ui/                    # shadcn/ui primitives (Base UI)
  lib/
    api-client.ts          # Bearer-token fetch wrapper with 401 retry
    server-auth.ts         # server-only signedIn adapter
    catalog.ts             # server-only API catalogue fetch + DTO adapters
    listing.ts             # listing form validation/API item mapping
    listing-draft-store.ts # persisted per-market draft queue
    cart-store.ts          # Zustand + localStorage carts, stock/MOQ/seller guards
    data.ts                # categories, markets, mock orders/account
    format.ts              # NPR currency + cart totals
    icons.ts               # Lucide icon maps
    types.ts               # domain types
    utils.ts               # cn()
  proxy.ts                 # Clerk middleware, opt-in protected routes
public/images/             # lot photography
design/reference/          # original Stitch HTML exports + QA scripts (not shipped)
docs/future/               # deferred feature plans (listing ownership permissions)
```

---

## Conventions

**Currency.** Everything is in Nepali Rupees, rendered as `रू 3,200` via `npr()` / `nprPrecise()` in
`src/lib/format.ts`. Digit grouping uses `en-IN` so values read `1,85,400`.

**Market.** The catalogue is Nepal-based: PAN/VAT instead of GSTIN, trade licences instead of APMC,
`+977` numbers, Bagmati/Koshi/Gandaki locations, and eSewa/Khalti alongside bank transfer. The
1.5 % line item is labelled *Belpatri facilitation fee*.

**Stock labels.** Always `In Stock` / `Out of Stock` — no yard or committee names inside stock
wording.

**Breakpoints.** Mobile-first below `md`; the desktop header and bottom tab bar switch at `md`
(768 px).

**Cache Components.** Pages that read `searchParams` or runtime auth (`/`, `/checkout`,
`/checkout/success`, `/vendors/[slug]`) must export `export const instant = false`.

**Formatting.** Use 2-space indentation. Frontend Biome is configured, but use targeted
`pnpm exec biome lint` checks rather than formatting unrelated files.

**Base UI notes.**
- `cn` is imported from `"cn"` inside `src/components/ui/*`.
- `Button` needs `nativeButton={false}` when rendered as a link via `render`.
- `TabsList` ships a horizontal `h-8`; use `h-auto!` to override it (see the cart page).

---

## Design reference & QA helpers

`design/reference/` contains the original Stitch desktop/mobile HTML exports used as the visual
source of truth, plus small CDP scripts for reviewing the running app:

| Script | Use |
| --- | --- |
| `shot.cjs <url> <out> <width> <height> [full]` | Screenshot any route at an exact viewport (including true 390 px mobile) |
| `flow-shot.cjs <url> <outDir> <width> <height> [customer\|business]` | Drives the account login flow and captures each step |
| `overflow-audit.cjs` | Checks routes at 390/768/1024/1440 for horizontal overflow |

These scripts require Chrome running with `--remote-debugging-port=9222`. The folder is for
development only and is not imported by the app.

---

## Next steps

1. Enforce verified-owner listing ownership in `backend/src/services/listing-policy.ts`, then feed
   `deletableIds` / action visibility to the UI (see `docs/future/listing-ownership-permissions.md`).
2. Move carts, checkout and orders to API routes and Postgres tables (including the self-purchase
   rule).
3. Add image upload for listings, seller onboarding/profile management, and verification UI.
4. Replace remaining mock account/order/notification data with live API data.
