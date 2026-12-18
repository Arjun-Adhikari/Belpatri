import type { IdentityEvent } from "../auth/types.ts";

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json {
  return typeof value === "object" && value !== null ? (value as Json) : {};
}

function pickString(source: Json, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value;
    }
  }
  return null;
}

/**
 * Clerk webhook payloads are snake_case at the wire level, while some SDK type
 * definitions describe camelCase. Parse defensively instead of trusting either.
 */
export function normalizeClerkUser(data: unknown): {
  subject: string;
  email: string | null;
  name: string | null;
} | null {
  const user = asRecord(data);
  const subject = pickString(user, "id");
  if (!subject) {
    return null;
  }

  const rawAddresses = user.email_addresses ?? user.emailAddresses;
  const addresses = Array.isArray(rawAddresses) ? rawAddresses.map(asRecord) : [];
  const primaryId = pickString(user, "primary_email_address_id", "primaryEmailAddressId");
  const primary = addresses.find((entry) => pickString(entry, "id") === primaryId) ?? addresses[0];
  const email = primary ? pickString(primary, "email_address", "emailAddress") : null;

  const first = pickString(user, "first_name", "firstName");
  const last = pickString(user, "last_name", "lastName");
  const username = pickString(user, "username");
  const name = [first, last].filter(Boolean).join(" ").trim() || username;

  return { subject, email, name };
}

/**
 * Provider adapter → provider-neutral event. Unknown event types return null
 * and are acknowledged (we don't want Svix retrying events we don't use).
 */
export function normalizeClerkEvent(event: { type: string; data: unknown }): IdentityEvent | null {
  if (event.type === "user.created" || event.type === "user.updated") {
    const user = normalizeClerkUser(event.data);
    if (!user) {
      return null;
    }
    return {
      type: event.type,
      identity: {
        provider: "clerk",
        subject: user.subject,
        email: user.email,
        name: user.name,
      },
    };
  }

  if (event.type === "user.deleted") {
    const subject = pickString(asRecord(event.data), "id");
    if (!subject) {
      return null;
    }
    return { type: "user.deleted", provider: "clerk", subject };
  }

  return null;
}
