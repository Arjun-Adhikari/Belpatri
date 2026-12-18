import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { db } from "../db/index.ts";
import { type NewProduct, type Product, products } from "../db/schema/products.ts";
import { AppError } from "../errors.ts";
import { assertSellerVerified, resolveSeller, type SellerType } from "./sellers.ts";

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const QUANTITY_PATTERN = /^\d+(\.\d{1,3})?$/;
const MAX_SLUG_LENGTH = 64;
const SLUG_ID_LENGTH = 8;
const MAX_PAGE_SIZE = 100;

export type ProductInput = {
  name: string;
  unit: Product["unit"];
  price: string;
  description?: string | null;
  category?: string | null;
  currency?: string;
  quantityAvailable?: string;
  imageUrl?: string | null;
  status?: Product["status"];
};

type ListFilters = {
  category?: string;
  limit?: number;
  offset?: number;
};

/**
 * `scope` is a discriminated union so a half-specified seller filter cannot be
 * expressed: either you list the public catalog, or you name the seller.
 *
 * Only `scope: "seller"` may filter by status — the public catalog is always
 * restricted to active products, so a caller cannot request drafts of others.
 */
export type ListProductsInput =
  | ({ scope: "all" } & ListFilters)
  | ({
      scope: "seller";
      sellerType: SellerType;
      userId: string;
      status?: Product["status"];
    } & ListFilters);

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH);
}

function assertMoney(value: string): void {
  if (!MONEY_PATTERN.test(value)) {
    throw new AppError("INVALID_PRICE");
  }
}

function assertQuantity(value: string): void {
  if (!QUANTITY_PATTERN.test(value)) {
    throw new AppError("INVALID_QUANTITY");
  }
}

export async function createProduct(params: {
  userId: string;
  sellerType: SellerType;
  input: ProductInput;
}): Promise<Product> {
  const { userId, sellerType, input } = params;

  const seller = await resolveSeller(userId, sellerType);
  assertSellerVerified(seller);

  const baseSlug = slugify(input.name);
  if (!baseSlug) {
    throw new AppError("INVALID_PRODUCT_NAME");
  }

  assertMoney(input.price);
  const quantity = input.quantityAvailable ?? "0";
  assertQuantity(quantity);

  // The id is generated up front and its prefix is part of the slug, so a slug
  // collision is impossible by construction — no retry loop, no dead branch.
  const id = randomUUID();
  const slug = `${baseSlug}-${id.slice(0, SLUG_ID_LENGTH)}`;

  const values: NewProduct = {
    id,
    name: input.name,
    slug,
    description: input.description ?? null,
    category: input.category ?? null,
    market: seller.type === "farmer" ? "farmer" : "vendor",
    unit: input.unit,
    price: input.price,
    currency: input.currency ?? "NPR",
    quantityAvailable: quantity,
    imageUrl: input.imageUrl ?? null,
    status: input.status ?? "draft",
    farmerId: seller.type === "farmer" ? seller.id : null,
    businessId: seller.type === "vendor" ? seller.id : null,
  };

  const [created] = await db.insert(products).values(values).returning();
  if (!created) {
    throw new AppError("PRODUCT_INSERT_FAILED");
  }
  return created;
}

export async function listProducts(input: ListProductsInput) {
  // Defensive validation for untyped callers (plain JS, and later HTTP bodies).
  // TypeScript forbids these shapes, but a missing `scope` must never silently
  // degrade into "list every seller's products".
  if (input?.scope !== "all" && input?.scope !== "seller") {
    throw new AppError("INVALID_SCOPE");
  }

  const conditions: SQL[] = [];

  if (input.scope === "seller") {
    if (!input.sellerType || !input.userId) {
      throw new AppError("INVALID_FILTER");
    }
    const seller = await resolveSeller(input.userId, input.sellerType);
    conditions.push(
      input.sellerType === "farmer"
        ? eq(products.farmerId, seller.id)
        : eq(products.businessId, seller.id),
    );
    if (input.status) {
      conditions.push(eq(products.status, input.status));
    }
  } else {
    // Public catalog: active listings only. Drafts/archived stay private to
    // their seller and are reachable only through scope "seller".
    conditions.push(eq(products.status, "active"));
  }

  if (input.category) {
    conditions.push(eq(products.category, input.category));
  }

  const limit = Math.min(Math.max(input.limit ?? 50, 1), MAX_PAGE_SIZE);
  const offset = Math.max(input.offset ?? 0, 0);

  return db.query.products.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    orderBy: [desc(products.createdAt)],
    limit,
    offset,
    with: { farmer: true, business: true },
  });
}

// ---------------------------------------------------------------------------
// Listing CRUD (HTTP-facing). These are separate from the Phase A seller
// functions above so `createProduct` keeps its verified-seller gate unchanged.
// Authorization is enforced in the route layer via `listing-policy.ts`.
// ---------------------------------------------------------------------------

export const MAX_BATCH_SIZE = 50;

export type ListingOwnerRef = {
  businessId: string | null;
  farmerId: string | null;
};

export type ListingItemInput = {
  name: string;
  description?: string | null | undefined;
  category: string;
  unit: Product["unit"];
  price: string;
  quantityAvailable?: string | undefined;
  minOrderQuantity?: string | undefined;
  shelfLife?: string | null | undefined;
  origin?: string | null | undefined;
};

export type UpdateListingInput = {
  name?: string | undefined;
  description?: string | null | undefined;
  category?: string | undefined;
  unit?: Product["unit"] | undefined;
  price?: string | undefined;
  quantityAvailable?: string | undefined;
  minOrderQuantity?: string | undefined;
  shelfLife?: string | null | undefined;
  origin?: string | null | undefined;
  status?: "draft" | "active" | "out_of_stock" | undefined;
};

export type PublicListingFilters = {
  market?: Product["market"] | undefined;
  category?: string | undefined;
  q?: string | undefined;
  sellerId?: string | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
};

type ListingRow = Product & {
  business: {
    id: string;
    name: string;
    slug: string;
    address: string | null;
    region: string | null;
  } | null;
  farmer: {
    id: string;
    farmName: string;
    address: string | null;
    region: string | null;
  } | null;
};

const OWNER_COLUMNS = {
  business: {
    columns: { id: true, name: true, slug: true, address: true, region: true },
  },
  farmer: {
    columns: { id: true, farmName: true, address: true, region: true },
  },
} as const;

/** Public JSON shape of a listing, shared by every product endpoint. */
export function toListingDto(row: ListingRow) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    category: row.category,
    market: row.market,
    unit: row.unit,
    price: row.price,
    currency: row.currency,
    quantityAvailable: row.quantityAvailable,
    minOrderQuantity: row.minOrderQuantity,
    shelfLife: row.shelfLife,
    origin: row.origin,
    imageUrl: row.imageUrl,
    status: row.status,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    vendor: row.business
      ? {
          id: row.business.id,
          name: row.business.name,
          slug: row.business.slug,
          location: row.business.address ?? row.business.region ?? null,
        }
      : null,
    farmer: row.farmer
      ? {
          id: row.farmer.id,
          name: row.farmer.farmName,
          location: row.farmer.address ?? row.farmer.region ?? null,
        }
      : null,
  };
}

export type ListingDto = ReturnType<typeof toListingDto>;

async function findListingById(id: string): Promise<ListingRow | undefined> {
  return db.query.products.findFirst({
    where: eq(products.id, id),
    with: OWNER_COLUMNS,
  });
}

function buildListingValues(params: {
  id: string;
  market: Product["market"];
  owner: ListingOwnerRef;
  input: ListingItemInput;
  createdBy: string;
}): NewProduct {
  const { id, market, owner, input, createdBy } = params;

  const baseSlug = slugify(input.name);
  if (!baseSlug) {
    throw new AppError("INVALID_PRODUCT_NAME");
  }

  assertMoney(input.price);
  const quantity = input.quantityAvailable ?? "0";
  assertQuantity(quantity);
  const minOrder = input.minOrderQuantity ?? "0";
  assertQuantity(minOrder);

  return {
    id,
    name: input.name,
    slug: `${baseSlug}-${id.slice(0, SLUG_ID_LENGTH)}`,
    description: input.description ?? null,
    category: input.category,
    market,
    unit: input.unit,
    price: input.price,
    currency: "NPR",
    quantityAvailable: quantity,
    minOrderQuantity: minOrder,
    shelfLife: input.shelfLife ?? null,
    origin: input.origin ?? null,
    imageUrl: null,
    status: "active",
    farmerId: owner.farmerId,
    businessId: owner.businessId,
    createdBy,
  };
}

/** Creates one active listing owned by `owner`. */
export async function createListing(params: {
  market: Product["market"];
  owner: ListingOwnerRef;
  input: ListingItemInput;
  createdBy: string;
}): Promise<ListingDto> {
  const { market, owner, input, createdBy } = params;
  const id = randomUUID();
  const values = buildListingValues({ id, market, owner, input, createdBy });

  const [created] = await db.insert(products).values(values).returning({ id: products.id });
  if (!created) {
    throw new AppError("PRODUCT_INSERT_FAILED");
  }

  const row = await findListingById(created.id);
  if (!row) {
    throw new AppError("PRODUCT_INSERT_FAILED");
  }
  return toListingDto(row);
}

/**
 * Uploads a draft queue atomically: every listing is inserted in one
 * transaction, or none are.
 */
export async function createListingsBatch(params: {
  market: Product["market"];
  owner: ListingOwnerRef;
  inputs: ListingItemInput[];
  createdBy: string;
}): Promise<ListingDto[]> {
  const { market, owner, inputs, createdBy } = params;

  if (inputs.length === 0 || inputs.length > MAX_BATCH_SIZE) {
    throw new AppError("INVALID_BATCH");
  }

  // Validate and build every row before opening the transaction, so a bad item
  // never leaves a partially validated batch.
  const prepared = inputs.map((input) => {
    const id = randomUUID();
    return { id, values: buildListingValues({ id, market, owner, input, createdBy }) };
  });

  const ids = await db.transaction(async (tx) => {
    const createdIds: string[] = [];
    for (const { id, values } of prepared) {
      await tx.insert(products).values(values);
      createdIds.push(id);
    }
    return createdIds;
  });

  const rows = await db.query.products.findMany({
    where: inArray(products.id, ids),
    with: OWNER_COLUMNS,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids
    .map((id) => byId.get(id))
    .filter((row): row is ListingRow => row !== undefined)
    .map(toListingDto);
}

/** Minimal row data the authorization policy needs before a mutation. */
export async function getListingAccessInfo(
  id: string,
): Promise<{ id: string; createdBy: string | null }> {
  const [row] = await db
    .select({ id: products.id, createdBy: products.createdBy })
    .from(products)
    .where(eq(products.id, id));
  if (!row) {
    throw new AppError("PRODUCT_NOT_FOUND");
  }
  return row;
}

/** Batch variant of `getListingAccessInfo`; unknown ids are simply absent. */
export async function getListingAccessInfos(
  ids: string[],
): Promise<Array<{ id: string; createdBy: string | null }>> {
  if (ids.length === 0) return [];
  return db
    .select({ id: products.id, createdBy: products.createdBy })
    .from(products)
    .where(inArray(products.id, ids));
}

/** Updates editable fields. `slug`, owner, market and archived state are fixed here. */
export async function updateListing(id: string, patch: UpdateListingInput): Promise<ListingDto> {
  const set: Partial<NewProduct> = { updatedAt: new Date() };

  if (patch.name !== undefined) {
    if (!slugify(patch.name)) {
      throw new AppError("INVALID_PRODUCT_NAME");
    }
    set.name = patch.name;
  }
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.category !== undefined) set.category = patch.category;
  if (patch.unit !== undefined) set.unit = patch.unit;
  if (patch.price !== undefined) {
    assertMoney(patch.price);
    set.price = patch.price;
  }
  if (patch.quantityAvailable !== undefined) {
    assertQuantity(patch.quantityAvailable);
    set.quantityAvailable = patch.quantityAvailable;
  }
  if (patch.minOrderQuantity !== undefined) {
    assertQuantity(patch.minOrderQuantity);
    set.minOrderQuantity = patch.minOrderQuantity;
  }
  if (patch.shelfLife !== undefined) set.shelfLife = patch.shelfLife;
  if (patch.origin !== undefined) set.origin = patch.origin;
  if (patch.status !== undefined) set.status = patch.status;

  const [updated] = await db
    .update(products)
    .set(set)
    .where(eq(products.id, id))
    .returning({ id: products.id });
  if (!updated) {
    throw new AppError("PRODUCT_NOT_FOUND");
  }

  const row = await findListingById(updated.id);
  if (!row) {
    throw new AppError("PRODUCT_NOT_FOUND");
  }
  return toListingDto(row);
}

/** Soft delete: keeps the row so future orders can still reference it. Idempotent. */
export async function archiveListing(id: string): Promise<ListingDto> {
  const [updated] = await db
    .update(products)
    .set({ status: "archived", updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning({ id: products.id });
  if (!updated) {
    throw new AppError("PRODUCT_NOT_FOUND");
  }

  const row = await findListingById(updated.id);
  if (!row) {
    throw new AppError("PRODUCT_NOT_FOUND");
  }
  return toListingDto(row);
}

/** Permanent delete: removes the rows entirely. Returns only the ids that existed. */
export async function deleteListings(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .delete(products)
    .where(inArray(products.id, ids))
    .returning({ id: products.id });
  return rows.map((row) => row.id);
}

/** Public product page lookup. Non-active listings are invisible here. */
export async function getPublicListingBySlug(slug: string): Promise<ListingDto | null> {
  const row = await db.query.products.findFirst({
    where: and(eq(products.slug, slug), eq(products.status, "active")),
    with: OWNER_COLUMNS,
  });
  return row ? toListingDto(row) : null;
}

export async function listPublicListings(filters: PublicListingFilters): Promise<{
  items: ListingDto[];
  total: number;
  limit: number;
  offset: number;
}> {
  const conditions: SQL[] = [eq(products.status, "active")];

  if (filters.market) {
    conditions.push(eq(products.market, filters.market));
  }
  if (filters.category) {
    conditions.push(eq(products.category, filters.category));
  }
  if (filters.sellerId) {
    const sellerClause = or(
      eq(products.businessId, filters.sellerId),
      eq(products.farmerId, filters.sellerId),
    );
    if (sellerClause) conditions.push(sellerClause);
  }
  if (filters.q) {
    const pattern = `%${filters.q}%`;
    const searchClause = or(
      ilike(products.name, pattern),
      ilike(products.description, pattern),
      ilike(products.origin, pattern),
      ilike(products.category, pattern),
    );
    if (searchClause) conditions.push(searchClause);
  }

  const where = and(...conditions);
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
  const offset = Math.max(filters.offset ?? 0, 0);

  const [rows, total] = await Promise.all([
    db.query.products.findMany({
      where,
      orderBy: [desc(products.createdAt), asc(products.name)],
      limit,
      offset,
      with: OWNER_COLUMNS,
    }),
    db.$count(products, where),
  ]);

  return { items: rows.map(toListingDto), total, limit, offset };
}

/** Listings the caller created, across every status. */
export async function listSellerListings(params: {
  createdBy: string;
  status?: Product["status"] | undefined;
}): Promise<ListingDto[]> {
  const conditions: SQL[] = [eq(products.createdBy, params.createdBy)];
  if (params.status) {
    conditions.push(eq(products.status, params.status));
  }

  const rows = await db.query.products.findMany({
    where: and(...conditions),
    orderBy: [desc(products.createdAt), asc(products.name)],
    limit: 200,
    with: OWNER_COLUMNS,
  });
  return rows.map(toListingDto);
}
