import { Router } from "express";
import type { createAuthenticate } from "../middleware/authenticate.ts";
import { accountSummaryHandler } from "./account.ts";

/**
 * Every `/api/v1` route is authenticated by default: `router.use` runs before
 * any handler, so a new route cannot accidentally ship unauthenticated.
 */
export function createV1Router(authenticate: ReturnType<typeof createAuthenticate>): Router {
  const router = Router();
  router.use(authenticate);
  router.get("/account/summary", accountSummaryHandler);
  return router;
}
