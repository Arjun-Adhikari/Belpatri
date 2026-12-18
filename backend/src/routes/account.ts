import { eq } from "drizzle-orm";
import type { Request, Response } from "express";
import { db } from "../db/index.ts";
import { businesses, farmers } from "../db/schema/index.ts";
import { AppError } from "../errors.ts";

/**
 * Reads exclusively from `req.currentUser.id` (internal UUID). No provider id,
 * no request-supplied user id.
 */
export async function accountSummaryHandler(req: Request, res: Response): Promise<void> {
  const current = req.currentUser;
  if (!current) {
    // The router already enforces this; kept as defense in depth.
    throw new AppError("UNAUTHENTICATED");
  }

  const [farmer] = await db
    .select({
      id: farmers.id,
      name: farmers.farmName,
      verificationStatus: farmers.verificationStatus,
    })
    .from(farmers)
    .where(eq(farmers.userId, current.id));

  const [business] = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      type: businesses.type,
      verificationStatus: businesses.verificationStatus,
    })
    .from(businesses)
    .where(eq(businesses.userId, current.id));

  const types: Array<"farmer" | "vendor"> = [];
  if (farmer) types.push("farmer");
  if (business) types.push("vendor");

  res.json({
    user: {
      id: current.id,
      email: current.email,
      name: current.name,
      role: current.role,
    },
    seller: {
      isSeller: types.length > 0,
      types,
      farmer: farmer ?? null,
      vendor: business ?? null,
    },
  });
}
