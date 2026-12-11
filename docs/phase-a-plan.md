# Phase A — Schema, KYC, and Products

Execution plan for the vendor + farmer sections (Belpatri self-managed section on hold).
Status: **executed 2026-12-03** — see `docs/phase-a-issues.md` for findings (including the
follow-up hardening pass, sections 5–11) and `README.md` for the resulting model.
Ordered tasks; each phase has an explicit acceptance check.

---

## Scope

**In:** `farmers`, `businesses`, `verification_documents`, `products`, `relations`, `users.isAdmin`, plus 5 correctness fixes.

**Out (parked):** Belpatri/self-managed section, orders, cart, auth/sessions, zod validation, pagination, helmet/CORS/rate limit, structured logging, tests/CI, deploy pipeline, soft delete, `categories` table, KYC file storage.

### Business rules encoded here

1. Any `users` row can buy. A user with **no** profiles is a customer-only account.
2. A user may hold a farmer profile and a business profile simultaneously (second one added later, KYC-gated).
3. Only `verificationStatus = 'verified'` profiles may create products (enforced in `src/services/sellers.ts`, not in SQL).
4. Verification is per profile; documents are per profile.
5. Self-purchase (`buyer.userId !== seller.userId`) is an **order-layer** rule — deferred.
6. When a user holds both profiles, product writes require `sellerType: "farmer" | "vendor"`.

---

## Phase 0 · Preflight

```powershell
Get-NetTCPConnection -LocalPort 5432 -State Listen   # Postgres must be listening
Get-ChildItem src\db\schema                          # expect only index.ts, users.ts
Get-ChildItem drizzle -Filter *.sql                  # expect only 0000_lean_jigsaw.sql
```

Backup before touching the DB:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -U postgres -d backend -F c -f "$env:TEMP\backend-pre-0001.dump"
```

Recommended: `git init` + initial commit before migrating, so file rollback is trivial.

No changes to `.env` / `.env.example` (currency is a DB default, not env).

---

## Phase 1 · Schema files

### 1.1 `src/db/schema/enums.ts` (new)

Shared enums must be declared **once** — `farmers` and `businesses` both use `verification_status`.

```ts
import { pgEnum } from "drizzle-orm/pg-core";

export const verificationStatusEnum = pgEnum("verification_status", ["pending", "verified", "rejected"]);
export const kycDocTypeEnum = pgEnum("kyc_doc_type", [
  "citizenship", "pan", "vat", "business_registration", "land_ownership", "other",
]);
export const kycDocStatusEnum = pgEnum("kyc_doc_status", ["pending", "approved", "rejected"]);
export const businessTypeEnum = pgEnum("business_type", [
  "retailer", "wholesaler", "restaurant", "processor", "other",
]);
export const productUnitEnum = pgEnum("product_unit", [
  "kg", "g", "lb", "piece", "dozen", "crate", "box", "litre", "packet",
]);
export const productStatusEnum = pgEnum("product_status", [
  "draft", "active", "out_of_stock", "archived",
]);
```

### 1.2 `src/db/schema/users.ts` (modify)

- add `isAdmin: boolean("is_admin").notNull().default(false)`
- remove `.unique()` from `email`
- add extras:

```ts
(t) => [
  uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
]
```

Effect: `ALTER TABLE users DROP CONSTRAINT users_email_unique` + functional unique index (case-insensitive email).

### 1.3 `src/db/schema/farmers.ts` (new)

```ts
export const farmers = pgTable("farmers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  farmName: text("farm_name").notNull(),
  description: text("description"),
  phone: text("phone"),
  region: text("region"),
  address: text("address"),
  verificationStatus: verificationStatusEnum("verification_status").notNull().default("pending"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  rejectionReason: text("rejection_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("farmers_verification_status_idx").on(t.verificationStatus),
]);
```

### 1.4 `src/db/schema/businesses.ts` (new)

Same shape as farmers, with `name` (not `farmName`) and `type: businessTypeEnum("type").notNull().default("other")`.

### 1.5 `src/db/schema/verification-documents.ts` (new)

```ts
export const verificationDocuments = pgTable("verification_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  farmerId: uuid("farmer_id").references(() => farmers.id, { onDelete: "cascade" }),
  businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
  docType: kycDocTypeEnum("doc_type").notNull(),
  fileUrl: text("file_url").notNull(),
  status: kycDocStatusEnum("status").notNull().default("pending"),
  notes: text("notes"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("verification_documents_single_subject", sql`num_nonnulls(${t.farmerId}, ${t.businessId}) = 1`),
  index("verification_documents_farmer_idx").on(t.farmerId),
  index("verification_documents_business_idx").on(t.businessId),
  index("verification_documents_status_idx").on(t.status),
]);
```

### 1.6 `src/db/schema/products.ts` (new)

Columns: `id`, `name`, `slug`, `description`, `category`, `unit`, `price numeric(12,2)`, `currency text default 'NPR'`, `quantityAvailable numeric(12,3)`, `imageUrl`, `status`, `farmerId`, `businessId`, timestamps.

```ts
(t) => [
  check("products_single_owner", sql`num_nonnulls(${t.farmerId}, ${t.businessId}) = 1`),
  check("products_price_non_negative", sql`${t.price} >= 0`),
  check("products_quantity_non_negative", sql`${t.quantityAvailable} >= 0`),
  uniqueIndex("products_farmer_slug_uq").on(t.farmerId, t.slug).where(sql`${t.farmerId} is not null`),
  uniqueIndex("products_business_slug_uq").on(t.businessId, t.slug).where(sql`${t.businessId} is not null`),
  index("products_farmer_idx").on(t.farmerId),
  index("products_business_idx").on(t.businessId),
  index("products_category_idx").on(t.category),
  index("products_status_idx").on(t.status),
]
```

Two **partial** unique indexes are required: Postgres treats `NULL` as distinct, so a single composite index would never constrain vendor rows.

### 1.7 `src/db/schema/relations.ts` (new)

- `usersRelations`: `farmer` (one), `business` (one)
- `farmersRelations` / `businessesRelations`: `user` (one), `products` (many), `documents` (many)
- `productsRelations`: `farmer` (one), `business` (one)
- `verificationDocumentsRelations`: `farmer`, `business`, `reviewer`

No import cycles: `products → profiles → users/enums`; `relations → all`.

### 1.8 `src/db/schema/index.ts` (modify)

Export enums, farmers, businesses, verification-documents, products, relations.

**Acceptance:** `pnpm typecheck` clean.

---

## Phase 2 · Runtime hardening + rule guard

### 2.1 `src/db/index.ts` (modify)

```ts
export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  options: "-c statement_timeout=10000",
});
pool.on("error", (err) => console.error("[pg] idle client error", err));
```

### 2.2 `src/services/sellers.ts` (new)

Single source of the "verified only" rule.

- `resolveSeller(userId, sellerType)` → profile or throw `AppError(404)`
- `assertSellerVerified(profile)` → throw `AppError(403, "SELLER_NOT_VERIFIED")`

### 2.3 `src/services/products.ts` (new)

- `createProduct({ userId, sellerType, input })` → resolve → assert verified → `slugify(name)` → insert; on `23505` retry with `-<4 random chars>` (max 3 attempts)
- `listProducts({ sellerType?, category?, status?, limit, offset })` using `db.query.products.findMany({ with: { farmer: true, business: true } })`

### 2.4 `src/services/verification.ts` (new)

- `verifyProfile({ profileType, profileId, adminUserId })` — asserts `users.isAdmin`, sets `verified` + `verifiedAt` + `verifiedBy`
- `rejectProfile({ profileType, profileId, adminUserId, reason })`

### 2.5 `src/errors.ts` (new) + `src/server.ts` (modify)

`AppError { status, code, message }`; error middleware maps `instanceof AppError` → status/code, keeps pg-code mapping as fallback.

**No new HTTP routes in Phase A** — auth doesn't exist yet, so endpoints would be insecure by construction. Phase B wires routes after sessions land.

**Acceptance:** `pnpm typecheck` clean; `node dist/server.js` still serves `/health`.

---

## Phase 3 · Migration

```powershell
pnpm db:generate --name profiles_products_kyc
```

Review `drizzle/0001_profiles_products_kyc.sql` — must contain:

- 6 `CREATE TYPE` (enums)
- `CREATE TABLE` farmers, businesses, verification_documents, products
- `ALTER TABLE users ADD COLUMN is_admin`
- `ALTER TABLE users DROP CONSTRAINT users_email_unique`
- `CREATE UNIQUE INDEX users_email_lower_uq`
- 2 partial unique indexes on products
- 4 CHECK constraints
- 8 indexes

Append the trigger block (drizzle-kit has no trigger API):

```sql
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_set_updated_at    BEFORE UPDATE ON users    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER farmers_set_updated_at  BEFORE UPDATE ON farmers  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER businesses_set_updated_at BEFORE UPDATE ON businesses FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER documents_set_updated_at BEFORE UPDATE ON verification_documents FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER products_set_updated_at BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

```powershell
pnpm db:migrate
pnpm db:check
```

**Never run `db:push`** — it does not know about the trigger and can drop objects it doesn't track.

---

## Phase 4 · Verification matrix

Script: `scripts/smoke-phase-a.ts`, run with `node scripts/smoke-phase-a.ts` (Node 24 strips types). Kept outside `src` so it never ships in `dist`.

| # | Scenario | Expected |
|---|---|---|
| 1 | pending farmer creates product | `403 SELLER_NOT_VERIFIED` |
| 2 | verified farmer creates product | succeeds, `businessId` null |
| 3 | verified vendor creates product | succeeds, `farmerId` null |
| 4 | both `farmerId` + `businessId` set | `23514` CHECK violation |
| 5 | negative `price` or `quantity` | `23514` |
| 6 | same slug, same seller | `23505`, retry yields suffix |
| 7 | same slug, different sellers | both succeed |
| 8 | `Foo@x.com` after `foo@x.com` | `23505` (case-insensitive) |
| 9 | `db.query.products.findMany({ with: { farmer: true, business: true } })` | correct owner, other side `null` |
| 10 | update a row, re-read | `updated_at > created_at` |
| 11 | non-admin calls `verifyProfile` | `403` |

Then:

```powershell
pnpm typecheck
pnpm build
```

Production run: `node dist/server.js` → `/health` → `{"ok":true,"db":"up"}`. Clean up smoke rows afterwards.

---

## Phase 5 · Handoff

- Add a README section: ASCII schema diagram, "how to add a table", migration workflow (`generate` → review → `migrate`), the no-`push` rule.
- Record deferred items: orders (self-purchase rule), auth, validation, KYC file storage, Belpatri section.

---

## Rollback

- **Files:** revert the listed files (or `git checkout` if initialized).
- **DB:** `pg_restore -U postgres -d backend --clean "$env:TEMP\backend-pre-0001.dump"`, or (data is empty) `DROP TABLE products, verification_documents, businesses, farmers CASCADE;` and restore `users_email_unique`.
- Drizzle has no down-migrations; the dump is the real safety net.

---

## Risks

| Risk | Mitigation |
|---|---|
| Shared enum declared twice → duplicate `CREATE TYPE` | single `enums.ts` |
| `NULL`-based unique indexes silently not enforcing | two **partial** indexes (tests 6/7) |
| `exactOptionalPropertyTypes` rejecting `undefined` in inserts | build objects conditionally |
| `noUncheckedIndexedAccess` on destructured rows | explicit `if (!row)` guards |
| Editing `0001` after `generate` | edit before `migrate`; regenerate from scratch if needed |
| Pool crash on idle client error | `pool.on("error")` before first query |
| Trigger invisible to drizzle snapshot | documented; `push` banned |

**Definition of done:** migration applied · 11/11 smoke checks pass · `typecheck` + `build` clean · prod `/health` green · no `console.error` noise on the happy path.
