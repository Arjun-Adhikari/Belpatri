import { sql } from "drizzle-orm";
import {
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { businesses } from "./businesses.ts";
import { productStatusEnum, productUnitEnum } from "./enums.ts";
import { farmers } from "./farmers.ts";

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    category: text("category"),
    unit: productUnitEnum("unit").notNull().default("kg"),
    price: numeric("price", { precision: 12, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("NPR"),
    quantityAvailable: numeric("quantity_available", { precision: 12, scale: 3 })
      .notNull()
      .default("0"),
    imageUrl: text("image_url"),
    status: productStatusEnum("status").notNull().default("draft"),
    farmerId: uuid("farmer_id").references(() => farmers.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("products_single_owner", sql`num_nonnulls(${t.farmerId}, ${t.businessId}) = 1`),
    check("products_price_non_negative", sql`${t.price} >= 0`),
    check("products_quantity_non_negative", sql`${t.quantityAvailable} >= 0`),
    uniqueIndex("products_farmer_slug_uq")
      .on(t.farmerId, t.slug)
      .where(sql`${t.farmerId} is not null`),
    uniqueIndex("products_business_slug_uq")
      .on(t.businessId, t.slug)
      .where(sql`${t.businessId} is not null`),
    index("products_category_idx").on(t.category),
    index("products_status_idx").on(t.status),
  ],
);

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
