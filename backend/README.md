# Belpatri backend

Express 5 + TypeScript + Drizzle ORM (PostgreSQL), running on Node 24 with native type stripping.

## Requirements

- Node.js >= 22 (developed on 24.13)
- pnpm 10 (`corepack enable`)
- PostgreSQL 13+ (developed on 18.4)

## Setup

```powershell
Copy-Item .env.example .env     # then edit DATABASE_URL / PORT
pnpm install
pnpm db:migrate
pnpm dev                        # http://localhost:8080
```

`.env` is git-ignored. Never commit real credentials.

On Neon, set `DATABASE_URL` to the pooled connection string for runtime and
`DATABASE_URL_UNPOOLED` to the direct connection string; `drizzle.config.ts`
prefers `DATABASE_URL_UNPOOLED` for migrations when it is present. A fresh Neon
database needs `pnpm db:migrate` (and optionally `node scripts/seed-catalogue.ts`)
before the API can serve data.

## Scripts

| Script | Purpose |
|---|---|
| `pnpm dev` | `node --watch src/server.ts` (no tsx/nodemon needed) |
| `pnpm build` | `tsc` → `dist/` |
| `pnpm start` | run the compiled build |
| `pnpm typecheck` | `tsc --noEmit` for `src/`, `scripts/` and `tests/` |
| `pnpm test` | `node --test` suite (21 cases: auth provisioning, concurrency, webhook parsing, listing validation/policy) |
| `pnpm lint` | Biome check (format + lint + import order) |
| `pnpm lint:fix` | apply safe Biome fixes |
| `pnpm db:generate` | schema → SQL migration in `drizzle/` |
| `pnpm db:migrate` | apply pending migrations |
| `pnpm db:check` | validate migration history |
| `pnpm db:studio` | Drizzle Studio |
| `node scripts/smoke-phase-a.ts` | end-to-end rule/constraint checks |
| `node scripts/smoke-auth.ts` | signed/tampered Clerk webhook + provisioning lifecycle (runs the real app in `AUTH_MODE=clerk`) |
| `node scripts/smoke-products.ts` | HTTP catalogue + listing lifecycle, auth barrier, batch upload/delete |
| `node scripts/seed-catalogue.ts` | idempotent catalogue seed (safe to re-run; restores missing seed rows) |

> **Never run `pnpm db:push`** against a real database. It does not know about the
> `set_updated_at()` triggers and can drop objects it does not track.

## Data model

```
auth_identities ──N:1── users ──1:0..1── farmers ──1:N── products
                              │              │
                              │              └──1:N── verification_documents
                              │
                              └──1:0..1── businesses ──1:N── products
                                             └──1:N── verification_documents
```

- External identities live in `auth_identities`, keyed by `(provider, provider_user_id)`.
  Domain tables reference `users.id` only — never a Clerk/Cognito subject.
- `users.role` is `customer | seller | admin`. It is an **account label plus the admin gate**;
  seller capability is derived from having a `farmers`/`businesses` profile.
- A `users` row with **no** profile is a customer-only account.
- One account may hold **both** a farmer and a business profile (second one added later, KYC-gated).
- `products` has exactly one owner: `farmer_id` **xor** `business_id` (`CHECK num_nonnulls(...) = 1`).
  `market = 'farmer'` exactly when the row is farmer-owned; `managed` and `vendor` rows are
  business-owned (`CHECK products_market_owner`).
- `verification_documents` has exactly one subject: `farmer_id` **xor** `business_id`.
- `products.price` / `quantity_available` / `min_order_quantity` are `numeric` with non-negative CHECKs.
- Listings also carry `market`, `min_order_quantity`, `shelf_life`, `origin` and `created_by`.
  New HTTP listings start `active`, with `image_url = null` until image upload exists.
- Currency defaults to **NPR**.
- Slugs are unique **per seller**, via two partial unique indexes (Postgres treats `NULL` as distinct).
- `users.email` is nullable (`NULL` = phone/OAuth-only sign-up) and unique case-insensitively
  **only among live accounts**: `unique (lower(email)) where deleted_at is null and email is not null`.
  Soft-deleting an account therefore releases its email for a genuinely new sign-up.

### Rules enforced in code, not SQL

| Rule | Where |
|---|---|
| Only `verificationStatus = 'verified'` profiles may publish | `src/services/sellers.ts` |
| Product writes need `sellerType: "farmer" \| "vendor"` | `src/services/products.ts` |
| Only `role = 'admin'` users may verify/reject profiles | `src/services/verification.ts` |
| Public catalogue shows `active` products only | `src/services/products.ts` |
| Every listing write requires a valid session | `src/routes/v1.ts` auth barrier |
| Listing ownership is **temporarily** open to any signed-in user | `src/services/listing-policy.ts` (`TODO(phase-2)`) |
| A buyer cannot purchase from their own profile | **deferred** — order layer (Phase B) |

### Error handling

`src/errors.ts` is the single source of truth: an `ERROR_CATALOG` keyed by code supplies the HTTP
status and default message, and `AppError` accepts only a known code — a typo is a compile error.
Postgres SQLSTATEs are mapped centrally (`23505`, `23503`, `23514`, `22P02`). Responses are
`{ error, code }` so clients can branch on `code` rather than message text.

### Catalogue and listing API

`/api/v1` has an explicit auth barrier in `src/routes/v1.ts`: public catalogue reads are
registered **before** `router.use(authenticate)`, so everything added after it is authenticated by
default.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/products` | public | Active listings; filters `market`, `category`, `q`, `sellerId`, `limit`, `offset` |
| `GET` | `/api/v1/products/:slug` | public | Active listing by slug (404 when unknown/archived) |
| `GET` | `/api/v1/stores` | public | Verified storefronts with their active listings |
| `GET` | `/api/v1/stores/:slug` | public | One storefront + active listings |
| `GET` | `/api/v1/account/summary` | session | Caller's internal user + seller profiles |
| `GET` | `/api/v1/listing-options` | session | Managed desk, verified vendors and farmers for the listing form |
| `GET` | `/api/v1/seller/products` | session | Listings created by the caller, all statuses |
| `POST` | `/api/v1/products` | session | Create one active listing |
| `POST` | `/api/v1/products/batch` | session | Create up to 50 listings atomically |
| `PATCH` | `/api/v1/products/:id` | session | Update editable fields/status |
| `DELETE` | `/api/v1/products/:id` | session | Archive (`status = 'archived'`) |
| `POST` | `/api/v1/products/batch-delete` | session | Permanently delete up to 50 ids |

Public responses use one DTO (`toListingDto`) with owner relations flattened to
`vendor` / `farmer`. Listing writes are validated with Zod (`src/validation/products.ts`);
`market`/`ownerId` resolve to exactly one owner, and the batch cap is `MAX_BATCH_SIZE = 50`.

Batch delete is deliberately different from the single `DELETE`: it is a **permanent** hard delete
used by the catalogue's select-to-delete UI. It dedupes requested ids, checks
`assertCanMutateListing` for every existing row, deletes in one statement, and returns
`{ deletedIds, missingIds, count }` so the client can clear rows that were already gone. Single
`DELETE` remains the soft archive used by seller listings.

The older `listProducts({ scope })` service helper remains for the Phase A seller functions.
`scope: "all"` is always restricted to `status = 'active'`; drafts and archived rows are only
reachable through `scope: "seller"`.

## Adding a table

1. Create `src/db/schema/<name>.ts` (enums go in `src/db/schema/enums.ts`, declared once).
2. Re-export it from `src/db/schema/index.ts`.
3. Add relations in `src/db/schema/relations.ts` (`fields` = source table columns, `references` = target columns).
4. `pnpm db:generate --name <change>` → review the SQL → `pnpm db:migrate`.
5. `pnpm typecheck && pnpm lint && pnpm build`.

## Current scope

Implemented: farmer/vendor profiles, KYC documents, products/listings, verification flow, the
provider-neutral authentication boundary (Clerk today), public catalogue/storefront reads, seller
listing CRUD, batch upload, and permanent batch delete. Listings are backed by Postgres and seeded
with the idempotent catalogue script.

Also implemented: Zod request validation for listing routes, pagination/filtering, CORS for the
frontend origin, a typed error catalogue, 21 unit tests, and three HTTP smoke scripts.

The public/storefront API contract is consumed by `my-app`, whose README documents the UI state
and routes. Deferred listing-ownership rules are tracked in
`my-app/docs/future/listing-ownership-permissions.md`.

Deferred: verified listing ownership (the `listing-policy.ts` TODO), orders/cart (incl.
self-purchase rule), onboarding/profile creation routes, image upload, Belpatri admin UI,
structured logging, CI, soft-delete revival policy, `categories` table, and KYC file storage.

See `docs/auth.md`, `docs/phase-a-plan.md` and `docs/phase-a-issues.md`.
