import express, { type NextFunction, type Request, type Response } from "express";
import { db, pool } from "./db/index.ts";
import { env } from "./env.ts";
import { AppError, pgErrorResponse } from "./errors.ts";

const app = express();
app.use(express.json());

app.get("/health", async (_req: Request, res: Response) => {
  try {
    await db.execute("select 1");
    res.json({ ok: true, db: "up", uptime: process.uptime() });
  } catch {
    res.status(503).json({ ok: false, db: "down" });
  }
});

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }

  const pgError = pgErrorResponse(err);
  if (pgError) {
    res.status(pgError.status).json({ error: pgError.message, code: pgError.code });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const server = app.listen(env.port, () => {
  console.log(`[${env.nodeEnv}] listening on http://localhost:${env.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
