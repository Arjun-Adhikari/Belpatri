import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { eq, sql } from "drizzle-orm";
import { provisionIdentity, softDeleteIdentity, type Tx } from "../src/auth/provision.ts";
import type { AuthIdentity } from "../src/auth/types.ts";
import { db, pool } from "../src/db/index.ts";
import { authIdentities } from "../src/db/schema/auth-identities.ts";
import { users } from "../src/db/schema/users.ts";
import { normalizeClerkEvent } from "../src/webhooks/clerk-event.ts";

class Rollback extends Error {}

/** Runs a test body inside a transaction that is always rolled back. */
async function inRollback<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  let captured: { value: T } | undefined;
  try {
    await db.transaction(async (tx) => {
      captured = { value: await fn(tx) };
      throw new Rollback();
    });
  } catch (err) {
    if (!(err instanceof Rollback)) {
      throw err;
    }
  }
  if (!captured) {
    throw new Error("rollback helper produced no result");
  }
  return captured.value;
}

function identity(
  subject: string,
  email: string | null,
  provider: AuthIdentity["provider"] = "dev",
): AuthIdentity {
  return { provider, subject, email, name: null };
}

after(async () => {
  await pool.end();
});

describe("provisionIdentity", () => {
  it("creates one user + identity and is idempotent for the same subject", async () => {
    await inRollback(async (tx) => {
      const first = await provisionIdentity(tx, identity("idem-1", "Idem@Example.com"));
      const second = await provisionIdentity(tx, identity("idem-1", "idem@example.com"));

      assert.equal(second.id, first.id);
      assert.equal(first.email, "idem@example.com");
      assert.equal(first.role, "customer");

      const rows = await tx
        .select()
        .from(authIdentities)
        .where(eq(authIdentities.providerUserId, "idem-1"));
      assert.equal(rows.length, 1);
      assert.equal(rows[0]?.userId, first.id);
    });
  });

  it("links a second provider to the same user when the email matches", async () => {
    await inRollback(async (tx) => {
      const clerk = await provisionIdentity(
        tx,
        identity("link-clerk", "shared@example.com", "clerk"),
      );
      const cognito = await provisionIdentity(
        tx,
        identity("link-cog", "shared@example.com", "cognito"),
      );

      assert.equal(cognito.id, clerk.id);

      const rows = await tx
        .select()
        .from(authIdentities)
        .where(eq(authIdentities.userId, clerk.id));
      assert.equal(rows.length, 2);
    });
  });

  it("provisions an account when the provider supplies no email", async () => {
    await inRollback(async (tx) => {
      const user = await provisionIdentity(tx, identity("phone-only", null));
      assert.equal(user.email, null);
      assert.equal(user.role, "customer");
    });
  });

  it("creates a brand-new account for a reused email after soft delete", async () => {
    await inRollback(async (tx) => {
      const old = await provisionIdentity(tx, identity("gone-1", "recycle@example.com"));
      assert.equal(await softDeleteIdentity(tx, "dev", "gone-1"), true);

      const fresh = await provisionIdentity(tx, identity("gone-2", "recycle@example.com"));
      assert.notEqual(fresh.id, old.id);
      assert.equal(fresh.deletedAt, null);
    });
  });

  it("does not mutate a soft-deleted account on a later update", async () => {
    await inRollback(async (tx) => {
      await provisionIdentity(tx, identity("frozen-1", "frozen@example.com"));
      await softDeleteIdentity(tx, "dev", "frozen-1");

      const again = await provisionIdentity(tx, {
        provider: "dev",
        subject: "frozen-1",
        email: "changed@example.com",
        name: "Changed",
      });
      assert.notEqual(again.deletedAt, null);
      assert.equal(again.email, "frozen@example.com");
    });
  });

  it("treats an unknown identity deletion as a no-op", async () => {
    await inRollback(async (tx) => {
      assert.equal(await softDeleteIdentity(tx, "dev", "does-not-exist"), false);
    });
  });
});

describe("concurrent provisioning", () => {
  it("creates exactly one user when two first-contact calls race", async () => {
    const subject = "race-1";
    const email = "race@example.com";

    try {
      const [a, b] = await Promise.all([
        db.transaction((tx) => provisionIdentity(tx, identity(subject, email))),
        db.transaction((tx) => provisionIdentity(tx, identity(subject, email))),
      ]);

      assert.equal(a.id, b.id);

      const rows = await db
        .select()
        .from(authIdentities)
        .where(eq(authIdentities.providerUserId, subject));
      assert.equal(rows.length, 1);
    } finally {
      await db.delete(authIdentities).where(eq(authIdentities.providerUserId, subject));
      await db.delete(users).where(sql`lower(${users.email}) = ${email}`);
    }
  });
});

describe("clerk webhook normalization", () => {
  it("reads snake_case payloads", () => {
    const event = normalizeClerkEvent({
      type: "user.created",
      data: {
        id: "user_123",
        first_name: "Asha",
        last_name: "Thapa",
        primary_email_address_id: "idn_1",
        email_addresses: [{ id: "idn_1", email_address: "asha@example.com" }],
      },
    });

    assert.deepEqual(event, {
      type: "user.created",
      identity: {
        provider: "clerk",
        subject: "user_123",
        email: "asha@example.com",
        name: "Asha Thapa",
      },
    });
  });

  it("reads camelCase payloads", () => {
    const event = normalizeClerkEvent({
      type: "user.updated",
      data: {
        id: "user_456",
        firstName: "Bikash",
        lastName: "Sharma",
        primaryEmailAddressId: "idn_2",
        emailAddresses: [{ id: "idn_2", emailAddress: "bikash@example.com" }],
      },
    });

    assert.equal(event?.type, "user.updated");
    if (event?.type === "user.updated") {
      assert.equal(event.identity.email, "bikash@example.com");
      assert.equal(event.identity.name, "Bikash Sharma");
    }
  });

  it("normalizes deletion by subject only", () => {
    const event = normalizeClerkEvent({ type: "user.deleted", data: { id: "user_789" } });
    assert.deepEqual(event, { type: "user.deleted", provider: "clerk", subject: "user_789" });
  });

  it("ignores unrelated events", () => {
    assert.equal(normalizeClerkEvent({ type: "session.created", data: {} }), null);
  });
});
