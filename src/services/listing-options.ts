import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "../db/index.ts";
import { businesses } from "../db/schema/businesses.ts";
import { farmers } from "../db/schema/farmers.ts";
import { AppError } from "../errors.ts";
import type { ListingMarket } from "../validation/products.ts";

/** The business row that owns every `managed` marketplace lot. */
export const MANAGED_DESK_SLUG = "belpatri-managed-sourcing-desk";

export type ListingOwner = {
  businessId: string | null;
  farmerId: string | null;
};

/** Options the listing form needs to pick an owner for a market. */
export async function getListingOptions() {
  const [managed] = await db
    .select({ id: businesses.id, name: businesses.name })
    .from(businesses)
    .where(eq(businesses.slug, MANAGED_DESK_SLUG));

  const vendors = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      slug: businesses.slug,
      address: businesses.address,
    })
    .from(businesses)
    .where(
      and(eq(businesses.verificationStatus, "verified"), ne(businesses.slug, MANAGED_DESK_SLUG)),
    )
    .orderBy(asc(businesses.name));

  const farmerRows = await db
    .select({
      id: farmers.id,
      name: farmers.farmName,
      region: farmers.region,
    })
    .from(farmers)
    .where(eq(farmers.verificationStatus, "verified"))
    .orderBy(asc(farmers.farmName));

  return {
    managed: managed ?? null,
    vendors,
    farmers: farmerRows,
  };
}

/**
 * Maps a market (+ the store/farmer chosen in the form) to the one owner
 * column the products table requires. Managed lots always belong to the
 * Belpatri managed desk business.
 */
export async function resolveListingOwner(
  market: ListingMarket,
  ownerId?: string,
): Promise<ListingOwner> {
  if (market === "managed") {
    const [desk] = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.slug, MANAGED_DESK_SLUG));
    if (!desk) {
      throw new AppError("INVALID_OWNER", "Managed desk has not been seeded");
    }
    return { businessId: desk.id, farmerId: null };
  }

  if (!ownerId) {
    throw new AppError(
      "INVALID_OWNER",
      market === "vendor" ? "A vendor store must be selected" : "A farmer must be selected",
    );
  }

  if (market === "vendor") {
    const [store] = await db
      .select({ id: businesses.id, verificationStatus: businesses.verificationStatus })
      .from(businesses)
      .where(eq(businesses.id, ownerId));
    if (store?.verificationStatus !== "verified") {
      throw new AppError("INVALID_OWNER", "Selected business store is not a verified store");
    }
    return { businessId: store.id, farmerId: null };
  }

  const [farmer] = await db
    .select({ id: farmers.id, verificationStatus: farmers.verificationStatus })
    .from(farmers)
    .where(eq(farmers.id, ownerId));
  if (farmer?.verificationStatus !== "verified") {
    throw new AppError("INVALID_OWNER", "Selected farmer is not verified");
  }
  return { businessId: null, farmerId: farmer.id };
}
