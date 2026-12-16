import { pgEnum } from "drizzle-orm/pg-core";

export const verificationStatusEnum = pgEnum("verification_status", [
  "pending",
  "verified",
  "rejected",
]);

export const kycDocTypeEnum = pgEnum("kyc_doc_type", [
  "citizenship",
  "pan",
  "vat",
  "business_registration",
  "land_ownership",
  "other",
]);

export const kycDocStatusEnum = pgEnum("kyc_doc_status", ["pending", "approved", "rejected"]);

export const businessTypeEnum = pgEnum("business_type", [
  "retailer",
  "wholesaler",
  "restaurant",
  "processor",
  "other",
]);

export const productUnitEnum = pgEnum("product_unit", [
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

export const productStatusEnum = pgEnum("product_status", [
  "draft",
  "active",
  "out_of_stock",
  "archived",
]);

export const productMarketEnum = pgEnum("product_market", ["managed", "vendor", "farmer"]);
