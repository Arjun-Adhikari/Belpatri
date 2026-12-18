import { eq } from "drizzle-orm";
import { db } from "../db/index.ts";
import { businesses } from "../db/schema/businesses.ts";
import { farmers } from "../db/schema/farmers.ts";
import { AppError } from "../errors.ts";

export type SellerType = "farmer" | "vendor";

export type SellerProfile = {
  type: SellerType;
  id: string;
  userId: string;
  name: string;
  verificationStatus: "pending" | "verified" | "rejected";
};

export async function resolveSeller(
  userId: string,
  sellerType: SellerType,
): Promise<SellerProfile> {
  if (sellerType === "farmer") {
    const [row] = await db.select().from(farmers).where(eq(farmers.userId, userId));
    if (!row) {
      throw new AppError("SELLER_PROFILE_NOT_FOUND", "This user has no farmer profile");
    }
    return {
      type: "farmer",
      id: row.id,
      userId: row.userId,
      name: row.farmName,
      verificationStatus: row.verificationStatus,
    };
  }

  const [row] = await db.select().from(businesses).where(eq(businesses.userId, userId));
  if (!row) {
    throw new AppError("SELLER_PROFILE_NOT_FOUND", "This user has no business profile");
  }
  return {
    type: "vendor",
    id: row.id,
    userId: row.userId,
    name: row.name,
    verificationStatus: row.verificationStatus,
  };
}

/**
 * Single source of the "only verified sellers may post" rule.
 * Every product write path must go through this.
 */
export function assertSellerVerified(seller: SellerProfile): void {
  if (seller.verificationStatus !== "verified") {
    throw new AppError(
      "SELLER_NOT_VERIFIED",
      `Seller profile is "${seller.verificationStatus}"; only verified sellers can publish products`,
    );
  }
}
