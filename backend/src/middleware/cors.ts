import type { NextFunction, Request, Response } from "express";

/**
 * Minimal CORS. The API is consumed by exactly one origin (the Next.js app) and
 * authenticates with `Authorization: Bearer`, so no cookies/credentials are
 * involved. Preflight is answered here, before any auth middleware, so an
 * `OPTIONS` request can never be rejected with 401.
 */
export function createCors(allowedOrigin: string) {
  return function cors(req: Request, res: Response, next: NextFunction): void {
    const origin = req.header("origin");

    if (origin && origin === allowedOrigin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }

    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
      res.setHeader("Access-Control-Max-Age", "600");
      res.status(204).end();
      return;
    }

    next();
  };
}
