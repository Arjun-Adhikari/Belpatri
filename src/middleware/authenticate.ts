import type { NextFunction, Request, Response } from "express";
import { ensureUser } from "../auth/provision.ts";
import type { AuthProvider } from "../auth/types.ts";
import { AppError } from "../errors.ts";

/**
 * Turns a verified provider identity into an internal actor.
 *
 * Webhook-latency fallback: if the caller is authenticated but has no
 * `auth_identities` row yet, `ensureUser` provisions them on the spot (single
 * advisory-locked path, shared with the webhook).
 */
export function createAuthenticate(provider: AuthProvider) {
  return async function authenticate(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const identity = await provider.identify(req);
      if (!identity) {
        throw new AppError("UNAUTHENTICATED");
      }

      const user = await ensureUser(identity);
      if (user.deletedAt !== null) {
        throw new AppError("ACCOUNT_DELETED");
      }

      req.currentUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
