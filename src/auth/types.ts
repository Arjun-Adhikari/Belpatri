import type { Request } from "express";

/** Identity providers this app has ever supported. Plain strings, not a DB enum. */
export type AuthProviderName = "clerk" | "cognito" | "dev";

/**
 * The only shape business code sees. Provider SDKs never leak past this type.
 */
export type AuthIdentity = {
  provider: AuthProviderName;
  subject: string;
  email?: string | null;
  name?: string | null;
  emailVerified?: boolean;
};

/**
 * Provider-neutral event emitted by a webhook adapter.
 */
export type IdentityEvent =
  | { type: "user.created" | "user.updated"; identity: AuthIdentity }
  | { type: "user.deleted"; provider: AuthProviderName; subject: string };

/**
 * THE AWS COGNITO SWAP POINT.
 *
 * To migrate, implement this interface against Cognito (`aws-jwt-verify`),
 * return `provider: "cognito"`, and register it in `src/auth/index.ts`.
 * `provisionIdentity`, the middleware, the account route, the schema, and the
 * frontend all stay untouched.
 */
export interface AuthProvider {
  readonly name: AuthProviderName;
  /** Verify the request's credentials and return the caller, or null. */
  identify(req: Request): Promise<AuthIdentity | null>;
}
