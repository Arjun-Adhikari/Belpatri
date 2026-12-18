import type { NextFunction, Request, Response } from "express";
import { handleIdentityEvent } from "../auth/provision.ts";
import { AppError } from "../errors.ts";
import { normalizeClerkEvent } from "./clerk-event.ts";

/**
 * Signature verification is the authentication for this route. Handler failures
 * propagate as 500 so Svix retries; an invalid signature is a 400 (and retrying
 * a forged payload is pointless).
 */
export async function clerkWebhookHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { verifyWebhook } = await import("@clerk/express/webhooks");
    const event = await verifyWebhook(req);
    const normalized = normalizeClerkEvent(event as { type: string; data: unknown });

    if (normalized) {
      await handleIdentityEvent(normalized);
    }

    res.status(200).json({ received: true });
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }

    const message = err instanceof Error ? err.message : "";
    if (/signature|verify|payload/i.test(message)) {
      next(new AppError("WEBHOOK_SIGNATURE_INVALID"));
      return;
    }

    // Transient failure (e.g. database down) → 500 so the delivery is retried.
    next(err);
  }
}
