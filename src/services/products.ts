import { randomUUID } from "node:crypto";
import { and, desc, eq, type SQL } from "drizzle-orm";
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
