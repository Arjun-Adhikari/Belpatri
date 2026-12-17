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
| `pnpm test` | `node --test` suite (auth provisioning, concurrency, webhook parsing) |
| `pnpm lint` | Biome check (format + lint + import order) |
| `pnpm lint:fix` | apply safe Biome fixes |
| `pnpm db:generate` | schema → SQL migration in `drizzle/` |
| `pnpm db:migrate` | apply pending migrations |
| `pnpm db:check` | validate migration history |
| `pnpm db:studio` | Drizzle Studio |
| `node scripts/smoke-phase-a.ts` | end-to-end rule/constraint checks |
| `node scripts/smoke-auth.ts` | signed/tampered Clerk webhook + provisioning lifecycle (runs the real app in `AUTH_MODE=clerk`) |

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
- `verification_documents` has exactly one subject: `farmer_id` **xor** `business_id`.
- `products.price` / `quantity_available` are `numeric` with non-negative CHECKs.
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
| Public catalog shows `active` products only | `src/services/products.ts` (`scope: "all"`) |
| A buyer cannot purchase from their own profile | **deferred** — order layer (Phase B) |

### Error handling

`src/errors.ts` is the single source of truth: an `ERROR_CATALOG` keyed by code supplies the HTTP
status and default message, and `AppError` accepts only a known code — a typo is a compile error.
Postgres SQLSTATEs are mapped centrally (`23505`, `23503`, `23514`, `22P02`). Responses are
`{ error, code }` so clients can branch on `code` rather than message text.

### Listing products

`listProducts` takes a discriminated union, so a half-specified seller filter cannot be typed:

```ts
await listProducts({ scope: "all", category: "vegetables" });
await listProducts({ scope: "seller", sellerType: "farmer", userId, status: "draft" });
```

`scope: "all"` is the public catalog and is always restricted to `status = 'active'`. Drafts and
archived rows are only reachable through `scope: "seller"`.

## Adding a table

1. Create `src/db/schema/<name>.ts` (enums go in `src/db/schema/enums.ts`, declared once).
2. Re-export it from `src/db/schema/index.ts`.
3. Add relations in `src/db/schema/relations.ts` (`fields` = source table columns, `references` = target columns).
4. `pnpm db:generate --name <change>` → review the SQL → `pnpm db:migrate`.
5. `pnpm typecheck && pnpm lint && pnpm build`.

## Current scope

Implemented: farmer/vendor profiles, KYC documents, products, verification flow, and the
authentication boundary (Clerk today, provider-neutral by construction).

HTTP routes: `GET /health`, `POST /api/v1/webhooks/clerk` (Clerk mode only), and the authenticated
`GET /api/v1/account/summary`. Everything under `/api/v1` is authenticated by default because
`src/routes/v1.ts` mounts `authenticate` with `router.use` before any handler.

Deferred: Belpatri self-managed section, orders/cart (incl. self-purchase rule), onboarding/profile
creation routes, request validation (zod), pagination, security middleware, structured logging,
CI, soft-delete revival policy, `categories` table, KYC file storage.

See `docs/auth.md`, `docs/phase-a-plan.md` and `docs/phase-a-issues.md`.
