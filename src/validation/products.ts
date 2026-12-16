import { z } from "zod";
import type { Product } from "../db/schema/products.ts";
import { AppError } from "../errors.ts";

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const QUANTITY_PATTERN = /^\d+(\.\d{1,3})?$/;

export const MAX_BATCH_SIZE = 50;

/** Accepts either a JSON number (e.g. 3200.5) or its decimal string form. */
function decimalInput(pattern: RegExp, label: string) {
  return z
    .union([z.string(), z.number()])
    .transform((value) => (typeof value === "number" ? String(value) : value.trim()))
    .refine((value) => pattern.test(value), {
      message: `${label} must be a non-negative decimal (e.g. "1200.50")`,
    });
}

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null));

const unitSchema = z.enum([
  "kg",
  "g",
  "lb",
  "quintal",
  "piece",
  "dozen",
  "crate",
  "box",
  "litre",
  "packet",
]);

const marketSchema = z.enum(["managed", "vendor", "farmer"]);

const statusSchema = z.enum(["draft", "active", "out_of_stock"]);

/** Fields every listing carries, regardless of market. */
const listingFields = {
  name: z.string().trim().min(2).max(160),
  description: nullableText(4000),
  category: z.string().trim().min(1).max(60),
  unit: unitSchema,
  price: decimalInput(MONEY_PATTERN, "price"),
  quantityAvailable: decimalInput(QUANTITY_PATTERN, "quantityAvailable"),
  minOrderQuantity: decimalInput(QUANTITY_PATTERN, "minOrderQuantity"),
  harvestBatch: nullableText(120),
  moisture: nullableText(60),
  shelfLife: nullableText(60),
  origin: nullableText(160),
};

/** One item inside a batch, or the body of a single create. */
export const createItemSchema = z.object({
  name: listingFields.name,
  description: listingFields.description.optional(),
  category: listingFields.category,
  unit: listingFields.unit,
  price: listingFields.price,
  quantityAvailable: listingFields.quantityAvailable.optional(),
  minOrderQuantity: listingFields.minOrderQuantity.optional(),
  harvestBatch: listingFields.harvestBatch.optional(),
  moisture: listingFields.moisture.optional(),
  shelfLife: listingFields.shelfLife.optional(),
  origin: listingFields.origin.optional(),
});

const ownerIdSchema = z.uuid().optional();

export const createListingSchema = z
  .object({
    market: marketSchema,
    ownerId: ownerIdSchema,
  })
  .extend(createItemSchema.shape);

export const createBatchSchema = z.object({
  market: marketSchema,
  ownerId: ownerIdSchema,
  items: z.array(createItemSchema).min(1).max(MAX_BATCH_SIZE),
});

/**
 * Update payload: every field optional, at least one required. `market`,
 * owner, `slug` and `status = archived` are intentionally not patchable here.
 */
export const updateListingSchema = z
  .object({
    name: listingFields.name.optional(),
    description: listingFields.description.optional(),
    category: listingFields.category.optional(),
    unit: listingFields.unit.optional(),
    price: listingFields.price.optional(),
    quantityAvailable: listingFields.quantityAvailable.optional(),
    minOrderQuantity: listingFields.minOrderQuantity.optional(),
    harvestBatch: listingFields.harvestBatch.optional(),
    moisture: listingFields.moisture.optional(),
    shelfLife: listingFields.shelfLife.optional(),
    origin: listingFields.origin.optional(),
    status: statusSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const listQuerySchema = z.object({
  market: marketSchema.optional(),
  category: z.string().trim().min(1).max(60).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  sellerId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const sellerListQuerySchema = z.object({
  status: z.enum(["draft", "active", "out_of_stock", "archived"]).optional(),
});

export const idParamSchema = z.uuid();

export const slugParamSchema = z.string().trim().min(1).max(200);

export const storeQuerySchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
});

export type CreateItemInput = z.infer<typeof createItemSchema>;

/** Batch parse: a bad item count reports INVALID_BATCH, bad fields report INVALID_PRODUCT_INPUT. */
export function parseBatchInput(data: unknown): CreateBatchBody {
  const result = createBatchSchema.safeParse(data);
  if (result.success) {
    return result.data;
  }
  const issue = result.error.issues[0];
  if (
    issue &&
    issue.path[0] === "items" &&
    issue.path.length === 1 &&
    (issue.code === "too_small" || issue.code === "too_big")
  ) {
    throw new AppError("INVALID_BATCH");
  }
  const path = issue && issue.path.length > 0 ? issue.path.join(".") : "body";
  throw new AppError("INVALID_PRODUCT_INPUT", `${path}: ${issue?.message ?? "invalid value"}`);
}
export type CreateListingBody = z.infer<typeof createListingSchema>;
export type CreateBatchBody = z.infer<typeof createBatchSchema>;
export type UpdateListingBody = z.infer<typeof updateListingSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
export type SellerListQuery = z.infer<typeof sellerListQuerySchema>;

export type ListingMarket = Product["market"];
export type ListingUnit = Product["unit"];
export type ListingStatus = Product["status"];

/** Validates an untyped HTTP payload, throwing the catalog error on failure. */
export function parseInput<T>(
  schema: z.ZodType<T>,
  data: unknown,
  code: "INVALID_PRODUCT_INPUT" | "INVALID_LISTING_QUERY" = "INVALID_PRODUCT_INPUT",
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue && issue.path.length > 0 ? issue.path.join(".") : "body";
    throw new AppError(code, `${path}: ${issue?.message ?? "invalid value"}`);
  }
  return result.data;
}
