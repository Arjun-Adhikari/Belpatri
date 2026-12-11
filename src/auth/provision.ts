import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import { authIdentities } from "../db/schema/auth-identities.ts";
import { type User, users } from "../db/schema/users.ts";
import type { AuthIdentity, AuthProviderName, IdentityEvent } from "./types.ts";

/** A drizzle transaction handle (webhook + adapter both run provisioning in one). */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function normalizeEmail(email: string | null | undefined): string | null {
  const trimmed = email?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

function normalizeName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Transaction-scoped advisory lock. Serialises provisioning for one identity
 * (and one email) so a webhook delivery and the first API request for the same
 * user can never create two rows. Hash collisions only cost extra waiting.
 */
async function lock(tx: Tx, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
}

async function findIdentityUser(
  tx: Tx,
  provider: AuthProviderName,
  subject: string,
): Promise<User | undefined> {
  const [row] = await tx
    .select({ user: users })
    .from(authIdentities)
    .innerJoin(users, eq(users.id, authIdentities.userId))
    .where(and(eq(authIdentities.provider, provider), eq(authIdentities.providerUserId, subject)))
    .limit(1);
  return row?.user;
}

/**
 * Idempotent: calling this twice for the same identity returns the same user.
 * Safe under concurrent calls because of the advisory lock.
 */
export async function provisionIdentity(tx: Tx, identity: AuthIdentity): Promise<User> {
  const email = normalizeEmail(identity.email);
  const name = normalizeName(identity.name);

  await lock(tx, `${identity.provider}:${identity.subject}`);

  const existing = await findIdentityUser(tx, identity.provider, identity.subject);
  if (existing) {
    // Keep profile data fresh, but never mutate a soft-deleted account.
    if (existing.deletedAt !== null) {
      return existing;
    }
    const nextEmail = email ?? existing.email;
    const nextName = name ?? existing.name;
    if (nextEmail !== existing.email || nextName !== existing.name) {
      const [updated] = await tx
        .update(users)
        .set({ email: nextEmail, name: nextName })
        .where(eq(users.id, existing.id))
        .returning();
      if (updated) {
        return updated;
      }
    }
    return existing;
  }

  // New identity. If a live user already owns this verified email (e.g. the same
  // person arriving through a second provider after a migration), attach the new
  // identity to that user instead of creating a duplicate account.
  if (email !== null) {
    await lock(tx, `email:${email}`);
    const [byEmail] = await tx
      .select()
      .from(users)
      .where(and(sql`lower(${users.email}) = ${email}`, isNull(users.deletedAt)))
      .limit(1);

    if (byEmail) {
      await tx.insert(authIdentities).values({
        userId: byEmail.id,
        provider: identity.provider,
        providerUserId: identity.subject,
      });
      return byEmail;
    }
  }

  const [created] = await tx.insert(users).values({ email, name }).returning();
  if (!created) {
    throw new Error("Failed to insert user during provisioning");
  }

  await tx.insert(authIdentities).values({
    userId: created.id,
    provider: identity.provider,
    providerUserId: identity.subject,
  });

  return created;
}

/** Soft-deletes the user behind an identity. Returns false if unknown (idempotent). */
export async function softDeleteIdentity(
  tx: Tx,
  provider: AuthProviderName,
  subject: string,
): Promise<boolean> {
  const [identity] = await tx
    .select({ userId: authIdentities.userId })
    .from(authIdentities)
    .where(and(eq(authIdentities.provider, provider), eq(authIdentities.providerUserId, subject)))
    .limit(1);

  if (!identity) {
    return false;
  }

  await tx
    .update(users)
    .set({ deletedAt: new Date() })
    .where(and(eq(users.id, identity.userId), isNull(users.deletedAt)));

  return true;
}

/**
 * Provider-neutral webhook handling. Both the Clerk adapter and a future Cognito
 * adapter call this; the logic below never imports a provider SDK.
 */
export async function handleIdentityEvent(event: IdentityEvent): Promise<void> {
  if (event.type === "user.deleted") {
    await db.transaction((tx) => softDeleteIdentity(tx, event.provider, event.subject));
    return;
  }
  await db.transaction((tx) => provisionIdentity(tx, event.identity));
}

/**
 * Hot-path resolution for authenticated requests.
 */
export async function ensureUser(identity: AuthIdentity): Promise<User> {
  const existing = await db.transaction((tx) =>
    findIdentityUser(tx, identity.provider, identity.subject),
  );
  if (existing) {
    return existing;
  }
  return db.transaction((tx) => provisionIdentity(tx, identity));
}
