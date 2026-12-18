# Phase A — Issues Log

Running log of bugs, surprises, and deviations found while executing `docs/phase-a-plan.md`.
Each entry: what happened, why, what was changed, and how it was verified.

Status legend: **FIXED** · **WORKED AROUND** · **DEFERRED**

---

<!-- entries appended below, newest last -->

## 1. `relations()` type error — `fields` / `references` reversed — **FIXED**

**Symptom**

```
src/db/schema/relations.ts(9,35): error TS2322: Type 'PgColumn<... tableName: "farmers" ...>'
is not assignable to type 'AnyColumn<{ tableName: "users"; }>'.
```

Four errors, all in `usersRelations`, all on the `one(...)` helper.

**Cause (confirmed against `drizzle-orm/relations.d.ts`, not guessed)**

In `drizzle-orm@0.45.4`:

```ts
one: <TForeignTable, TColumns extends [AnyColumn<{ tableName: TTableName }>, ...]>(
  table: TForeignTable,
  config?: RelationConfig<TTableName, TForeignTable["_"]["name"], TColumns>,
) => One<...>
```

`TTableName` is the **source** table passed to `relations()`. So:

- `fields` → columns of the **source** table
- `references` → columns of the **target** table (`one()`'s first argument)

`usersRelations` had it inverted:

```ts
// wrong
farmer: one(farmers, { fields: [farmers.userId], references: [users.id] })

// correct
farmer: one(farmers, { fields: [users.id], references: [farmers.userId] })
```

Why only `usersRelations` failed: it is the only place where the relation points *against* the FK direction (users is the referenced side). `farmersRelations`, `productsRelations`, and `verificationDocumentsRelations` are defined from the FK side, so their original order was already correct.

**False start (recorded for honesty)**

First diagnosis blamed `exactOptionalPropertyTypes` (the error was `TS2375` before the flag was removed, `TS2322` after). That was wrong — removing the flag only changed the error code, not the failure. The flag was **restored**; `tsconfig.json` is unchanged from the approved plan. The schema was fixed instead.

**Verified**

`pnpm typecheck` exits 0 with `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` all enabled.

---

## 2. `createProduct` slug-retry had an unreachable fallback — **FIXED**

**Symptom (self-review, not runtime)**

```ts
} catch (err) {
  if (isUniqueViolation(err) && attempt < 2) continue;
  throw err;                     // <- throws on the 3rd conflict
}
...
throw new AppError(409, "SLUG_CONFLICT", ...);   // <- never reached
```

A third consecutive slug collision leaked a raw `23505` (mapped to the generic
`UNIQUE_VIOLATION`) instead of the intended `SLUG_CONFLICT`, and the final `AppError`
was dead code.

**Fix**

The catch now only rethrows non-unique violations; exhausting all attempts falls through
to `AppError(409, "SLUG_CONFLICT")`. Non-unique errors still propagate untouched.

**Verified**

`pnpm typecheck` 0; smoke test 6 still passes (suffix on collision).

---

## 3. `listProducts({ sellerType })` without `userId` silently ignored the filter — **FIXED**

**Symptom (self-review)**

```ts
if (params.sellerType && params.userId) { ... }   // half-specified filter = no filter
```

Calling it with only `sellerType` returned **every** seller's products while looking like a
filtered query — a data-leak shape once this is wired to an HTTP route.

**Fix**

```ts
if ((params.sellerType === undefined) !== (params.userId === undefined)) {
  throw new AppError(400, "INVALID_FILTER", "sellerType and userId must be provided together");
}
```

**Verified**

Smoke check `12b. listProducts rejects sellerType without userId` passes.

---

## 4. Two redundant indexes — **FIXED (migration `0002`)**

`products_farmer_idx` / `products_business_idx` duplicated the leading column of
`products_farmer_slug_uq` / `products_business_slug_uq`. Because the owner CHECK guarantees
`farmer_id`/`business_id` is never `NULL` for the matching seller type, the partial unique
indexes already serve those lookups.

Dropped in `drizzle/0002_drop_redundant_product_indexes.sql`. Verified against `pg_indexes`:
`products` now has `products_pkey`, `products_farmer_slug_uq`, `products_business_slug_uq`,
`products_category_idx`, `products_status_idx` — no others.

---

# Hardening pass — 2026-12-03

Follow-up work that removes the four findings above **by construction** rather than by patch.
Ordered as it was executed.

## 5. Slug retry loop deleted — id-derived slug

**Before:** 3 attempts with `randomUUID().slice(0, 4)` as a suffix on collision, plus a
fallback `AppError` that only fired after 3 collisions.

**Now:** the row id is generated first and its prefix is part of the slug:

```ts
const id = randomUUID();
const slug = `${baseSlug}-${id.slice(0, 8)}`;
```

One insert, no loop, no collision path, no dead branch. The partial unique indexes remain as a
database backstop (smoke `7b` proves they still reject a hand-written duplicate).

Trade-off: URLs carry an 8-char suffix. If clean URLs are wanted later, keep `slug` cosmetic and
put the UUID in the route path.

## 6. Error catalog replaces scattered status codes

**Before:** `new AppError(403, "NOT_ADMIN", "Admin privileges required")` repeated at every call
site — status and code could drift, and a typo in a code string was not a compile error.

**Now:** `src/errors.ts` owns one `ERROR_CATALOG` keyed by code; `AppError` takes only the code
(plus an optional detail message) and reads `status` from the catalog. `ErrorCode` is
`keyof typeof ERROR_CATALOG`, so an unknown code is a **type error**.

The same file maps pg SQLSTATE → HTTP for `23505`, `23503`, `23514`, and now `22P02`
(malformed numeric/input syntax → 400 instead of a 500).

## 7. `listProducts` input is a discriminated union — and it had two leaks

**Before:** optional `sellerType`/`userId` pair, guarded at runtime (finding #3).

**Now:** `scope: "all" | "seller"` — the illegal half-specified shape cannot be typed.

Two leaks were found while converting it, both caught by the smoke test:

**7a. A missing `scope` fell through to "list everything".** The first version only validated
inside the `scope === "seller"` branch, so an untyped caller passing `{ sellerType: "farmer" }`
with no `scope` got the full catalog. Fixed by validating the discriminant **before** branching:

```ts
if (input?.scope !== "all" && input?.scope !== "seller") {
  throw new AppError("INVALID_SCOPE");
}
```

Smoke `12b` covers it. This matters because HTTP request bodies are untyped at the boundary.

**7b. `scope: "all"` returned drafts and archived rows from every seller.** A public catalog
must never expose unpublished listings. `status` filtering is now only available on
`scope: "seller"`; `scope: "all"` always adds `status = 'active'`. Smoke `9c`/`9d` cover both
directions.

## 8. Scripts are now typechecked

`tsconfig.scripts.json` extends the main config with `rootDir: "."`, `noEmit`, and
`include: ["src", "scripts"]`. `pnpm typecheck` runs **both** projects, so the smoke script can no
longer drift out of type safety. (Previously `scripts/` was excluded from `tsconfig.json`.)

## 9. Biome added, matching the frontend

`biome.json` (v2.6.5, 2-space indent, double quotes, 100 cols, recommended rules, import
organizing), scoped to `**/*.ts` and `**/*.json` with `node_modules`, `dist`, `drizzle` ignored.
`pnpm lint` / `pnpm lint:fix`. Docs are intentionally not reformatted by the linter.

## 10. Unauthenticated `/users` write routes removed

The pre-Phase-A demo routes (`GET /users`, `GET /users/:id`, `POST /users`) were deleted from
`src/server.ts` — `POST /users` was an unauthenticated write endpoint. The server now exposes only
`GET /health`, a JSON 404 for everything else, and the error middleware. Verified at runtime:
`/users` → `404 {"error":"Not found"}`.

When auth lands, user management returns behind an authenticated, admin-gated route.

## 11. Server lifecycle

`src/server.ts` now closes the HTTP server **and** the pg pool on `SIGINT`/`SIGTERM`. This is a
single-process app today; once it runs behind a load balancer the drain window needs a timeout.

---

## Deviations from the plan (no action required)

| Deviation | Reason |
|---|---|
| `pool` also sets `application_name = "belpatri-backend"` | free observability in `pg_stat_activity` |
| Service-level `INVALID_PRICE` / `INVALID_QUANTITY` format checks | avoids a raw `22P02` 500 for malformed numeric input |
| Error responses include a `code` field | clients can branch on `code`, not message text |
| 26 smoke assertions instead of the planned 11 | added no-owner, KYC subject cases, scope guards, draft-leak cases |
| Migration `0002` drops two indexes created in `0001` | schema was already applied; a second migration is the only forward-only way |
| `slug` carries an 8-char id suffix | removes the collision path entirely (finding #5) |
| Docs are not covered by biome | keeps hand-written prose formatting stable |

---

## Phase A execution summary — 2026-12-03

| Step | Result |
|---|---|
| `pnpm db:generate --name profiles_products_kyc` | `drizzle/0001_profiles_products_kyc.sql` |
| Review + trigger block appended | 6 enums, 4 tables, 4 CHECKs, 2 partial unique indexes, 5 triggers |
| `pnpm db:migrate` | applied |
| Catalog verification script | all objects present, CHECKs normalized by Postgres |
| `pnpm db:generate --name drop_redundant_product_indexes` | `drizzle/0002_...sql` — 2 drops, no other drift |
| `pnpm db:migrate` (second) | applied — 3 migrations total |
| `node scripts/smoke-phase-a.ts` | **26 passed, 0 failed** |
| `pnpm typecheck` (app + scripts) | clean |
| `pnpm lint` | clean, 21 files |
| `pnpm build` / `pnpm db:check` | clean |
| `node dist/server.js` → `/health`, `/users`, `/nope` | `{"ok":true,"db":"up"}`, `404 {"error":"Not found"}`, `404 {"error":"Not found"}` |
| Post-run row counts | users 0, farmers 0, businesses 0, products 0, verification_documents 0 |

Pre-migration backup: `%TEMP%\backend-pre-0001.dump`.

---

## Known gaps (deliberately not addressed in Phase A)

| Gap | Impact | Planned |
|---|---|---|
| Services import the `db` singleton | no transaction scoping, tests share one DB, no multi-tenant | P1 — inject `db`/`tx` |
| `userId` is a service parameter | IDOR the moment it comes from a request body | P1 — `actor` from session |
| No request validation | untyped JSON reaches services | P1 — zod at the boundary |
| No auth | only `/health` is exposed, so nothing is reachable | P1 |
| No test runner / CI | smoke script is manual and uses a live DB | P1 — vitest + ephemeral Postgres |
| `users.isAdmin` boolean | no roles, no least privilege | P2 — roles |
| No audit log for verify/reject | can't prove who approved a seller | P2 |
| `verification_documents.file_url` is plain text | PII exposure, no access control | P2 — signed URLs + retention |

---

## Authentication slice - 2026-12-11

Gap table above is partly closed here; see `docs/auth.md` for the full design.

| Gap | Status |
|---|---|
| No auth | Closed - `AuthProvider` adapter, `authenticate` middleware, Clerk webhook, dev provider |
| `users.isAdmin` boolean | Closed - `users.role` (`customer`/`seller`/`admin`) with a CHECK, `is_admin` dropped |
| No test runner / CI | Partly closed - `pnpm test` (node:test, 11 cases at this slice, now 21; rollback-isolated); CI still absent |
| Services import the `db` singleton | Unchanged - new auth services take `tx`; older services still use the singleton |
| `userId` is a service parameter | Unchanged - `req.currentUser.id` exists, services not yet refactored to `actor` |
| Soft deletes | `users.deleted_at` exists; single listing `DELETE` soft-archives, while the newer batch-delete endpoint intentionally hard-deletes |

### Migration notes

- `0003_auth_identities.sql` adds `auth_identities`, makes `users.email` nullable, adds `role` and
  `deleted_at`, and replaces the full email unique index with a partial one
  (`where deleted_at is null and email is not null`). The `is_admin -> role` backfill is appended
  by hand because drizzle-kit does not emit data statements.
- `0004_drop_is_admin.sql` drops `is_admin`. Split from `0003` because drizzle-kit prompts
  interactively when a column is dropped and another added in the same table, and the prompt needs
  a TTY.
- Apply both together; code from this commit reads `role` and never `is_admin`.

---

## Catalogue, listings, and batch delete - 2026-12-17/18

Implementation went beyond Phase A's initial product table: the marketplace now reads a real
Postgres-backed catalogue, sellers manage listings, and the UI supports both archive and
permanent batch delete.

### Schema and migrations

- `0005_product_listing_fields.sql` adds the listing contract: `market` (`managed | vendor |
  farmer`), `min_order_quantity`, `shelf_life`, `origin`, `created_by`, and the
  `products_market_owner` CHECK tying `market = 'farmer'` to farmer ownership. New listings
  default `quantity_available` from the form, `image_url = null`, and `status = 'active'`.
- `0006_slow_vance_astro.sql` removes the harvest-batch and moisture fields from the schema,
  seed data, validation, services, and API DTOs. No product field for either remains.
- Neon runtime uses the pooled `DATABASE_URL`; migrations prefer direct
  `DATABASE_URL_UNPOOLED` (`drizzle.config.ts`). The pooler rejected startup
  `options: "-c statement_timeout=..."`, so `src/db/index.ts` enforces a client-side
  `query_timeout: 10_000` instead.
- Database is seeded with `node scripts/seed-catalogue.ts` (idempotent; deterministic ids allow
  restoring missing seed rows without duplicating existing ones).

### Auth barrier and routes

`src/routes/v1.ts` registers public catalogue reads **before** `router.use(authenticate)`:
`/products`, `/products/:slug`, `/stores`, `/stores/:slug`. Everything after the barrier is
session-protected and includes account summary, listing options, seller listings, single/batch
create, single update/archive, and permanent batch delete.

- `POST /api/v1/products/batch` accepts up to 50 items and inserts them in one transaction.
- `DELETE /api/v1/products/:id` remains a soft archive (`status = 'archived'`).
- `POST /api/v1/products/batch-delete` is a **permanent hard delete** added for the catalogue
  select-to-delete UI. It dedupes ids, policy-checks every existing row, deletes in one SQL
  statement, and returns `{ deletedIds, missingIds, count }`.
- `listing-options` returns only verified vendors/farmers plus the managed desk; the managed desk
  row owns `managed` listings and is excluded from the vendor list.
- `src/services/listing-policy.ts` is the single authorization chokepoint for all listing writes.
  It is intentionally open to any valid signed-in user for now; verified-owner rules are deferred
  and tracked in `my-app/docs/future/listing-ownership-permissions.md`.

### Tests and smoke checks

- `pnpm test`: 21 tests, adding listing validation and listing-policy coverage.
- `scripts/smoke-products.ts` covers public reads, auth barriers, listing lifecycle, batch create,
  batch delete with deleted + already-missing ids, and idempotent repeat delete. Counts are
  DB-derived so seeded data changes do not cause false failures.
- `scripts/seed-catalogue.ts` restored the missing seed listing after smoke cleanup; test-only
  `onion` and `garlic` rows were archived rather than hard-deleted.

### Frontend cutover

- Catalogue pages and vendor storefronts now fetch the backend API via `src/lib/catalog.ts`
  (`import "server-only"`) and adapt listing DTOs into UI products; the app no longer renders mock
  products from `src/lib/data.ts`.
- Seller UI adds queued draft uploads (`POST /products/batch`), `seller/listings` edit/archive,
  and select-to-delete with 50-id chunking matching `MAX_BATCH_SIZE`.
- Batch-delete UI treats `deletedIds ∪ missingIds` as resolved (clears selection, cart snapshots,
  and local tombstones); only HTTP/network/401 failures keep items selected.
- Server pages call `src/lib/server-auth.ts` (`server-only`) instead of importing Clerk directly,
  keeping provider-specific server auth behind one adapter. Route fallbacks (`error.tsx`,
  `loading.tsx`, `not-found.tsx`) were added for the App Router.
