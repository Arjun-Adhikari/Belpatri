import express, { type Application, type NextFunction, type Request, type Response } from "express";
import { getAuthProvider } from "./auth/index.ts";
import { db, pool } from "./db/index.ts";
import { env } from "./env.ts";
import { AppError, pgErrorResponse } from "./errors.ts";
import { createAuthenticate } from "./middleware/authenticate.ts";
import { createCors } from "./middleware/cors.ts";
import { createV1Router } from "./routes/v1.ts";

function notFound(_req: Request, res: Response): void {
  res.status(404).json({ error: "Not found" });
}

function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }

  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ error: "Malformed JSON body", code: "INVALID_JSON" });
    return;
  }

  const pgError = pgErrorResponse(err);
  if (pgError) {
    res.status(pgError.status).json({ error: pgError.message, code: pgError.code });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}

export async function createApp(): Promise<Application> {
  const app = express();
  app.disable("x-powered-by");
  app.use(createCors(env.frontendUrl));

  // Raw body for the webhook ONLY, ahead of express.json(). Signature
  // verification needs the exact bytes Clerk sent.
  if (env.authMode === "clerk" && env.clerkWebhookSecret) {
    const { clerkWebhookHandler } = await import("./webhooks/clerk.ts");
    app.post(
      "/api/v1/webhooks/clerk",
      express.raw({ type: "application/json" }),
      clerkWebhookHandler,
    );
  } else if (env.authMode === "clerk") {
    // Keep the path reserved and honest until the signing secret is configured,
    // instead of letting the request fall through to the authenticated router.
    app.post(
      "/api/v1/webhooks/clerk",
      express.raw({ type: "application/json" }),
      (_req: Request, res: Response) => {
        res.status(503).json({
          error: "Clerk webhook is not configured",
          code: "WEBHOOK_NOT_CONFIGURED",
        });
      },
    );
    console.warn(
      "[auth] CLERK_WEBHOOK_SIGNING_SECRET is not set - Clerk webhook disabled; " +
        "users are provisioned on their first authenticated request.",
    );
  }

  app.use(express.json({ limit: "1mb" }));

  if (env.authMode === "clerk") {
    const { clerkMiddleware } = await import("@clerk/express");
    app.use(clerkMiddleware());
  }

  const authenticate = createAuthenticate(await getAuthProvider());

  app.get("/health", async (_req: Request, res: Response) => {
    try {
      await db.execute("select 1");
      res.json({ ok: true, db: "up", uptime: process.uptime(), authMode: env.authMode });
    } catch {
      res.status(503).json({ ok: false, db: "down" });
    }
  });

  app.use("/api/v1", createV1Router(authenticate));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

export { pool };
