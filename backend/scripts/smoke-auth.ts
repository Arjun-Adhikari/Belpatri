/**
 * End-to-end auth smoke test.
 *
 * Runs the real Express app in `AUTH_MODE=clerk` with a locally generated Svix
 * secret, then drives the webhook route over HTTP:
 *
 *   - unsigned / tampered payload  -> 400 WEBHOOK_SIGNATURE_INVALID
 *   - correctly signed delivery    -> 200 and one user + identity
 *   - redelivery of the same msg   -> 200 and still one user + identity
 *   - user.updated                 -> profile refreshed
 *   - user.deleted                 -> soft delete
 *   - re-signup with a used email  -> new user
 *   - missing bearer token         -> 401 on /api/v1/account/summary
 *
 * Env must be assigned before importing the app, so every project import is
 * dynamic. Run with: node scripts/smoke-auth.ts
 */
import { createHmac, randomUUID } from "node:crypto";

const WEBHOOK_SECRET =
  "whsec_" + Buffer.from("belpatri-smoke-signing-key-32bytes").toString("base64");

process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "clerk";
process.env.CLERK_PUBLISHABLE_KEY = "pk_test_Y2xlcmsuZXhhbXBsZS5jb20k";
process.env.CLERK_SECRET_KEY = "sk_test_smoke_smoke_smoke_smoke_smoke";
process.env.CLERK_WEBHOOK_SIGNING_SECRET = WEBHOOK_SECRET;

const { createApp, pool } = await import("../src/app.ts");
const { db } = await import("../src/db/index.ts");
const { authIdentities, users } = await import("../src/db/schema/index.ts");
const { and, eq, inArray, like, sql } = await import("drizzle-orm");

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: unknown): void {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail === undefined ? "" : ` -> ${JSON.stringify(detail)}`}`);
  }
}

function sign(body: string, msgId: string, timestamp = Math.floor(Date.now() / 1000)) {
  const key = Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", key)
    .update(`${msgId}.${timestamp}.${body}`)
    .digest("base64");
  return {
    "content-type": "application/json",
    "svix-id": msgId,
    "svix-timestamp": String(timestamp),
    "svix-signature": `v1,${signature}`,
  };
}

const app = await createApp();
const server = app.listen(0);
await new Promise<void>((resolve) => server.once("listening", () => resolve()));

const address = server.address();
if (!address || typeof address === "string") {
  throw new Error("server did not expose a TCP port");
}
const base = `http://127.0.0.1:${address.port}`;

async function postWebhook(body: string, headers: Record<string, string>) {
  const response = await fetch(`${base}/api/v1/webhooks/clerk`, {
    method: "POST",
    headers,
    body,
  });
  const text = await response.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: response.status, body: json as { code?: string } };
}

const suffix = randomUUID().slice(0, 8);
const subject = `user_smoke_${suffix}`;
const email = `smoke+webhook-${suffix}@example.com`;

const payload = {
  type: "user.created",
  data: {
    id: subject,
    first_name: "Webhook",
    last_name: "Smoke",
    primary_email_address_id: "idn_1",
    email_addresses: [{ id: "idn_1", email_address: email }],
  },
};

try {
  // 1. No signature.
  {
    const body = JSON.stringify(payload);
    const res = await postWebhook(body, { "content-type": "application/json" });
    check("unsigned webhook is rejected", res.status === 400, res);
  }

  // 2. Tampered body under a valid signature.
  {
    const original = JSON.stringify(payload);
    const headers = sign(original, `msg_${suffix}_tamper`);
    const tampered = original.replace("Webhook", "Mallory");
    const res = await postWebhook(tampered, headers);
    check("tampered webhook is rejected", res.status === 400, res);
  }

  // 3. Valid delivery.
  {
    const body = JSON.stringify(payload);
    const headers = sign(body, `msg_${suffix}_created`);
    const res = await postWebhook(body, headers);
    check("signed webhook is accepted", res.status === 200, res);

    const [identity] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.providerUserId, subject));
    check("identity row created", Boolean(identity));

    const [user] = identity
      ? await db.select().from(users).where(eq(users.id, identity.userId))
      : [];
    check("user row created with normalized email", user?.email === email, user);
    check("new users default to customer role", user?.role === "customer", user?.role);
    check("user is not deleted", user?.deletedAt === null, user?.deletedAt);
  }

  // 4. Redelivery of the same message (Svix retry).
  {
    const body = JSON.stringify(payload);
    const headers = sign(body, `msg_${suffix}_created`);
    const res = await postWebhook(body, headers);
    check("redelivery is acknowledged", res.status === 200, res);

    const rows = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.providerUserId, subject));
    check("redelivery stays idempotent", rows.length === 1, rows.length);
  }

  // 5. Profile update.
  {
    const body = JSON.stringify({
      ...payload,
      type: "user.updated",
      data: { ...payload.data, first_name: "Updated", last_name: "Name" },
    });
    const res = await postWebhook(body, sign(body, `msg_${suffix}_updated`));
    check("user.updated is accepted", res.status === 200, res);

    const [identity] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.providerUserId, subject));
    const [user] = identity
      ? await db.select().from(users).where(eq(users.id, identity.userId))
      : [];
    check("profile name refreshed", user?.name === "Updated Name", user?.name);
  }

  // 6. Soft delete.
  {
    const body = JSON.stringify({ type: "user.deleted", data: { id: subject } });
    const res = await postWebhook(body, sign(body, `msg_${suffix}_deleted`));
    check("user.deleted is accepted", res.status === 200, res);

    const [identity] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.providerUserId, subject));
    const [user] = identity
      ? await db.select().from(users).where(eq(users.id, identity.userId))
      : [];
    check("account is soft deleted", user?.deletedAt instanceof Date, user?.deletedAt);
  }

  // 7. A different person signs up with the released email.
  {
    const newSubject = `user_smoke_${suffix}_b`;
    const body = JSON.stringify({
      type: "user.created",
      data: { ...payload.data, id: newSubject },
    });
    const res = await postWebhook(body, sign(body, `msg_${suffix}_created_b`));
    check("re-signup with a recycled email is accepted", res.status === 200, res);

    const rows = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`);
    check("recycled email produces a second user row", rows.length === 2, rows.length);
    check(
      "the new account is live",
      rows.filter((row) => row.deletedAt === null).length === 1,
      rows.map((row) => row.deletedAt),
    );
  }

  // 8. The API itself is closed without a session.
  {
    const response = await fetch(`${base}/api/v1/account/summary`);
    const json = (await response.json()) as { code?: string };
    check("account summary requires a token", response.status === 401, response.status);
    check("401 carries UNAUTHENTICATED", json.code === "UNAUTHENTICATED", json);
  }
} finally {
  // Remove every row this run created.
  const smokeUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(like(sql`lower(${users.email})`, `smoke+webhook-${suffix}%`));
  const ids = smokeUsers.map((row) => row.id);
  if (ids.length > 0) {
    await db.delete(authIdentities).where(inArray(authIdentities.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
  await db
    .delete(authIdentities)
    .where(
      and(
        eq(authIdentities.provider, "clerk"),
        like(authIdentities.providerUserId, `user_smoke_${suffix}%`),
      ),
    );

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
}
