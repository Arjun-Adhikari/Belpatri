import type { UserRole } from "../db/schema/users.ts";

declare global {
  namespace Express {
    interface Request {
      /** Set by `createAuthenticate`; always an internal user UUID. */
      currentUser?: {
        id: string;
        email: string | null;
        name: string | null;
        role: UserRole;
      };
    }
  }
}
