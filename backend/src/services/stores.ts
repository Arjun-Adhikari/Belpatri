import { and, asc, desc, eq, ilike, inArray, ne, or, type SQL } from "drizzle-orm";
import { db } from "../db/index.ts";
import { businesses } from "../db/schema/businesses.ts";
import { products } from "../db/schema/products.ts";
import { MANAGED_DESK_SLUG } from "./listing-options.ts";
import { toListingDto } from "./products.ts";

const STORE_COLUMNS = {
  id: businesses.id,
  name: businesses.name,
  slug: businesses.slug,
  type: businesses.type,
  description: businesses.description,
  region: businesses.region,
  address: businesses.address,
  licenseNo: businesses.licenseNo,
  leadTime: businesses.leadTime,
  minOrder: businesses.minOrder,
};

const LISTING_WITH = {
  business: {
    columns: { id: true, name: true, slug: true, address: true, region: true },
  },
  farmer: {
    columns: { id: true, farmName: true, address: true, region: true },
  },
} as const;

type StoreRow = {
  id: string;
  name: string;
  slug: string;
  type: "retailer" | "wholesaler" | "restaurant" | "processor" | "other";
  description: string | null;
  region: string | null;
  address: string | null;
  licenseNo: string | null;
  leadTime: string | null;
  minOrder: string | null;
};

async function activeProductsByBusiness(businessId: string) {
  const rows = await db.query.products.findMany({
    where: and(eq(products.status, "active"), eq(products.businessId, businessId)),
    orderBy: [desc(products.createdAt), asc(products.name)],
    with: LISTING_WITH,
  });
  return rows.map(toListingDto);
}

/** Verified vendor storefronts for the Vendor Store directory. */
export async function listStores(q?: string) {
  const conditions: SQL[] = [
    eq(businesses.verificationStatus, "verified"),
    ne(businesses.slug, MANAGED_DESK_SLUG),
  ];

  if (q) {
    const pattern = `%${q}%`;
    const search = or(
      ilike(businesses.name, pattern),
      ilike(businesses.description, pattern),
      ilike(businesses.address, pattern),
      ilike(businesses.region, pattern),
    );
    if (search) conditions.push(search);
  }

  const stores = await db
    .select(STORE_COLUMNS)
    .from(businesses)
    .where(and(...conditions))
    .orderBy(asc(businesses.name));

  if (stores.length === 0) {
    return { items: [] as Array<StoreRow & { products: ReturnType<typeof toListingDto>[] }> };
  }

  const ids = stores.map((store) => store.id);
  const rows = await db.query.products.findMany({
    where: and(eq(products.status, "active"), inArray(products.businessId, ids)),
    orderBy: [desc(products.createdAt), asc(products.name)],
    with: LISTING_WITH,
  });

  const grouped = new Map<string, ReturnType<typeof toListingDto>[]>();
  for (const row of rows) {
    if (!row.businessId) continue;
    const list = grouped.get(row.businessId) ?? [];
    list.push(toListingDto(row));
    grouped.set(row.businessId, list);
  }

  return {
    items: stores.map((store) => ({ ...store, products: grouped.get(store.id) ?? [] })),
  };
}

/** One verified storefront and its active catalogue. */
export async function getStoreBySlug(slug: string) {
  const [store] = await db
    .select(STORE_COLUMNS)
    .from(businesses)
    .where(
      and(
        eq(businesses.slug, slug),
        eq(businesses.verificationStatus, "verified"),
        ne(businesses.slug, MANAGED_DESK_SLUG),
      ),
    );
  if (!store) {
    return null;
  }

  const items = await activeProductsByBusiness(store.id);
  return { store, products: items };
}
