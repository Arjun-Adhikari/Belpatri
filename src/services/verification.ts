import { eq } from "drizzle-orm";
import { db } from "../db/index.ts";
import { businesses } from "../db/schema/businesses.ts";
import { farmers } from "../db/schema/farmers.ts";
import { users } from "../db/schema/users.ts";
import { AppError } from "../errors.ts";
import type { SellerType } from "./sellers.ts";

async function assertAdmin(adminUserId: string): Promise<void> {
  const [user] = await db
    .select({ isAdmin: users.isAdmin })
    .from(users)
    .where(eq(users.id, adminUserId));
  if (!user) {
    throw new AppError("USER_NOT_FOUND", "Admin user does not exist");
  }
  if (!user.isAdmin) {
    throw new AppError("NOT_ADMIN");
  }
}

export async function verifyProfile(params: {
  profileType: SellerType;
  profileId: string;
  adminUserId: string;
}) {
  const { profileType, profileId, adminUserId } = params;
  await assertAdmin(adminUserId);

  if (profileType === "farmer") {
    const [updated] = await db
      .update(farmers)
      .set({
        verificationStatus: "verified",
        verifiedAt: new Date(),
        verifiedBy: adminUserId,
        rejectionReason: null,
      })
      .where(eq(farmers.id, profileId))
      .returning();
    if (!updated) {
      throw new AppError("PROFILE_NOT_FOUND", "Farmer profile does not exist");
    }
    return updated;
  }

  const [updated] = await db
    .update(businesses)
    .set({
      verificationStatus: "verified",
      verifiedAt: new Date(),
      verifiedBy: adminUserId,
      rejectionReason: null,
    })
    .where(eq(businesses.id, profileId))
    .returning();
  if (!updated) {
    throw new AppError("PROFILE_NOT_FOUND", "Business profile does not exist");
  }
  return updated;
}

export async function rejectProfile(params: {
  profileType: SellerType;
  profileId: string;
  adminUserId: string;
  reason: string;
}) {
  const { profileType, profileId, adminUserId, reason } = params;
  await assertAdmin(adminUserId);

  if (!reason.trim()) {
    throw new AppError("REJECTION_REASON_REQUIRED");
  }

  if (profileType === "farmer") {
    const [updated] = await db
      .update(farmers)
      .set({
        verificationStatus: "rejected",
        verifiedAt: null,
        verifiedBy: adminUserId,
        rejectionReason: reason,
      })
      .where(eq(farmers.id, profileId))
      .returning();
    if (!updated) {
      throw new AppError("PROFILE_NOT_FOUND", "Farmer profile does not exist");
    }
    return updated;
  }

  const [updated] = await db
    .update(businesses)
    .set({
      verificationStatus: "rejected",
      verifiedAt: null,
      verifiedBy: adminUserId,
      rejectionReason: reason,
    })
    .where(eq(businesses.id, profileId))
    .returning();
  if (!updated) {
    throw new AppError("PROFILE_NOT_FOUND", "Business profile does not exist");
  }
  return updated;
}
