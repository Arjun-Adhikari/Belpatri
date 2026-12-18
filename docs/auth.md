# Authentication boundary

Clerk is the current identity provider, but **no business code knows that**. The goal is that
swapping to AWS Cognito (or a self-hosted IdP) changes one adapter file and one migration-free
schema addition (`auth_identities.provider` is plain text on purpose).

## The one rule

> Business routes, services and feature UI never import a provider SDK.

Allowed Clerk imports:

| File | Why |
|---|---|
| `src/auth/clerk-provider.ts` | verify the session token |
| `src/webhooks/clerk.ts` | verify the webhook signature |
| `src/auth/index.ts` | select the active provider |

Everything else consumes `AuthIdentity` / `req.currentUser`.

## Request flow (backend)

```
Authorization: Bearer <session JWT>
        │
        ▼
provider.identify(req)          src/auth/clerk-provider.ts
  getAuth(req) → { userId }     (Clerk)
        │  provider-neutral AuthIdentity { provider, subject, email?, name? }
        ▼
ensureUser(identity)            src/auth/provision.ts
  identity row? → yes → return user
                 → no  → provisionIdentity() inside a transaction
        │
        ▼
req.currentUser = { id, email, role }   ← internal UUID, never the provider subject
        │
        ▼
route handlers read req.currentUser.id
```

`authenticate` is mounted by `src/routes/v1.ts` with `router.use`, so a newly added `/api/v1`
route cannot ship unauthenticated by accident.

## Provisioning rules (`src/auth/provision.ts`)

- **Identity-first, email-second.** Lookups are always by `(provider, provider_user_id)`.
  Email is an attribute, never a key. You can change your email; you cannot change your subject.
- **Serialized.** Each provisioning transaction takes
  `pg_advisory_xact_lock(hashtext('<provider>:<subject>'))` before reading, so a webhook delivery
  and the first API request for the same user cannot create two rows. A second lock on
  `email:<email>` protects the "attach to existing live user" path.
- **Idempotent.** Calling `provisionIdentity` twice returns the same user.
- **Soft-deleted accounts are frozen.** Updating a deleted user is a no-op; the account is rejected
  with `403 ACCOUNT_DELETED` at the middleware.
- **Re-signup after deletion creates a new user.** The partial unique index
  `unique (lower(email)) where deleted_at is null and email is not null` releases the email, so a
  recycled address starts a fresh account with no access to old orders. A late `user.deleted`
  webhook for the *old* subject cannot touch the new row, because deletion is resolved by
  `(provider, subject)`.

## Webhook flow (backend)

`POST /api/v1/webhooks/clerk` is mounted **before** `express.json()` with
`express.raw({ type: "application/json" })` — signature verification needs the exact bytes.

```
verifyWebhook(req)                 @clerk/express/webhooks (svix)
        │  signature invalid → 400 WEBHOOK_SIGNATURE_INVALID
        ▼
normalizeClerkEvent(...)           src/webhooks/clerk-event.ts  (pure, unit-tested)
        │  provider-neutral IdentityEvent
        ▼
handleIdentityEvent(...)           user.created / user.updated → provisionIdentity
                                   user.deleted               → softDeleteIdentity
        │
        ▼
200 { received: true }
```

Handler failures (e.g. database down) return **500** so Svix retries. Unknown event types are
acknowledged with 200 and ignored.

## Auth modes

`AUTH_MODE` selects the provider. `AUTH_MODE=dev` is **rejected at startup** when
`NODE_ENV=production`.

| Mode | Behaviour |
|---|---|
| `dev` (default in development) | Every request is a fixed local identity. Override per request with `x-dev-user`, `x-dev-email`; send `x-dev-user: anonymous` to simulate a signed-out caller. |
| `clerk` | Verifies Clerk session tokens. Requires `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. `CLERK_WEBHOOK_SIGNING_SECRET` is optional: without it the webhook route returns `503 WEBHOOK_NOT_CONFIGURED` and users are provisioned on their first authenticated request. |

The dev provider exists so the full Next → Express → Postgres loop can be built and tested before
a Clerk instance is wired. It cannot run in production.

## Enabling Clerk

1. Create a Clerk application, copy the API keys into `backend/.env`:
   ```
   AUTH_MODE=clerk
   CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   CLERK_WEBHOOK_SIGNING_SECRET=whsec_...   # optional; see step 2
   FRONTEND_URL=http://localhost:3000
   ```
2. Optional but recommended: in the Clerk dashboard, add a webhook endpoint
   `https://<api-host>/api/v1/webhooks/clerk` subscribed to `user.created`, `user.updated`,
   `user.deleted`, and copy the signing secret into `CLERK_WEBHOOK_SIGNING_SECRET`. Until it is
   set, the route answers `503 WEBHOOK_NOT_CONFIGURED` and the first authenticated request
   provisions the user instead (same advisory-locked code path).
3. Optional but recommended: add the custom session claims
   `{"email": "{{user.primary_email_address}}", "name": "{{user.full_name}}"}`.
   Without them, the adapter makes one `clerkClient.users.getUser()` call per new session to fill
   the gap (the default Clerk token carries no profile claims).
4. Copy `my-app/.env.example` → `my-app/.env.local` and fill in the publishable/secret keys.

The frontend env vars are exact; Core 3 removed `NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL`, so
post-auth redirects use `NEXT_PUBLIC_CLERK_SIGN_{IN,UP}_FALLBACK_REDIRECT_URL` (both `/account`).

## Frontend

| File | Role |
|---|---|
| `src/proxy.ts` | `clerkMiddleware()` + `createRouteMatcher` **opt-in** protection for `/checkout`, `/account`, `/orders`, `/seller`, `/admin`. Catalog, products, vendors and `/cart` stay public. |
| `src/app/layout.tsx` | `<ClerkProvider>` inside `<body>` (required by Core 3 when `cacheComponents: true`). The shared chrome is wrapped in `<Suspense>` because it calls `usePathname()`. |
| `src/app/(auth)/sign-in`, `sign-up` | Clerk's hosted pages, rendered without marketplace chrome. Each wraps Clerk's browser-rendered form in `<Suspense>` — Cache Components refuses to prerender it otherwise. |
| `src/components/auth/auth-controls.tsx` | The header's only Clerk-aware element (`<Show when="signed-in" / "signed-out">`). |
| `src/components/auth/use-sign-out.ts` | Wraps `useClerk().signOut()` so account UI stays provider-free. |
| `src/lib/api-client.ts` | `useApiClient()` → `Authorization: Bearer <getToken()>`, with one `skipCache` retry on 401. |
| `src/lib/server-auth.ts` | `getServerAuthState()` for server components; the only server-side `auth()` call site. Keeps `@clerk/nextjs/server` behind the adapter. |

Server pages (`src/app/page.tsx`, `src/app/vendors/[slug]/page.tsx`) call `getServerAuthState()`
and pass a plain `signedIn` boolean to client components. The catalogue delete bar therefore
renders from the server session instead of flickering through a client auth check; feature
components still use `useAuthState()` for interactive actions.

Listing writes are currently gated by **valid sign-in only** in
`backend/src/services/listing-policy.ts`. Verified-profile ownership is deliberately deferred;
see `my-app/docs/future/listing-ownership-permissions.md`.

### Why Bearer tokens, not cookies

Next runs on `:3000` and Express on `:8080` — different origins. A Clerk cookie set on `:3000` is
not sent to `:8080`, and making it cross-site would need `SameSite=None; Secure` plus CSRF work.
`getToken()` → `Authorization: Bearer` sidesteps both, and matches the shape a Cognito token has.

## Testing

```powershell
pnpm test                    # 21 unit tests: idempotency, concurrent provisioning, soft-delete, webhook parsing, listing validation/policy
node scripts/smoke-auth.ts   # 18 HTTP-level checks against the real app in AUTH_MODE=clerk
```

`pnpm test` runs against the real database and wraps each case in a transaction that is rolled
back, so it leaves no rows behind and needs no cleanup.

`scripts/smoke-auth.ts` proves the parts that unit tests cannot: it generates a local Svix signing
secret, boots the real Express app with `AUTH_MODE=clerk`, and asserts that

- an unsigned payload and a tampered payload are both rejected with `400 WEBHOOK_SIGNATURE_INVALID`;
- a correctly signed `user.created` creates exactly one user + identity;
- redelivering the same message is idempotent;
- `user.updated` refreshes the profile and `user.deleted` soft-deletes the account;
- signing up again with the soft-deleted email creates a **new** live account;
- `/api/v1/account/summary` returns `401 UNAUTHENTICATED` without a token.

It cleans up every row it creates. Tests that require minting a real Clerk session token are
deliberately not included: the boundary is a stub-able interface (`AuthProvider`), so
provider-specific behaviour is verified in Clerk's own SDK, not here.

## Swapping to Cognito

1. Add `src/auth/cognito-provider.ts` implementing `AuthProvider`
   (`identify()` verifies the JWT with `aws-jwt-verify`, returns `provider: "cognito"`).
2. Register it in `src/auth/index.ts` (`AUTH_MODE=cognito`).
3. Add `src/webhooks/cognito.ts` that verifies the trigger payload and emits the same
   `IdentityEvent` shape through `handleIdentityEvent`.
4. Run a one-off backfill only if you migrate existing Clerk users; nothing else changes.
   No schema migration, no route change, no frontend change — the frontend swap is
   `ClerkProvider` → your provider and `getToken()` → your token source.

## Known limitations

- `createRouteMatcher()` is deprecated in `@clerk/nextjs` 7 and will be removed next major. The
  replacement is `await auth.protect()` inside each protected server resource. `src/proxy.ts` is
  the single place that enumerates protected paths, so migration is mechanical.
- Middleware gating is not a substitute for resource checks. The API enforces auth itself; the
  proxy exists to give signed-out users a redirect instead of an empty page.
- No account-revive path by design. Deleting and re-signing-up creates a new user.
- `users.phone` does not exist yet; phone-OTP identities are stored with `email = NULL`.
