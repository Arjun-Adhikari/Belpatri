import type { Request, Response } from "express";
import { createApp } from "../src/app.ts";

let appPromise: ReturnType<typeof createApp> | undefined;

/**
 * Vercel serverless entrypoint. Reuses one Express app per warm function so
 * routes, CORS and auth setup only run once per instance. Local development
 * still uses `src/server.ts` (HTTP server + graceful shutdown).
 */
export default async function handler(req: Request, res: Response): Promise<void> {
  appPromise ??= createApp();
  const app = await appPromise;
  app(req, res);
}
