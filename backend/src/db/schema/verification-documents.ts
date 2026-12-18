import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { businesses } from "./businesses.ts";
import { kycDocStatusEnum, kycDocTypeEnum } from "./enums.ts";
import { farmers } from "./farmers.ts";
import { users } from "./users.ts";

export const verificationDocuments = pgTable(
  "verification_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    farmerId: uuid("farmer_id").references(() => farmers.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    docType: kycDocTypeEnum("doc_type").notNull(),
    fileUrl: text("file_url").notNull(),
    status: kycDocStatusEnum("status").notNull().default("pending"),
    notes: text("notes"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "verification_documents_single_subject",
      sql`num_nonnulls(${t.farmerId}, ${t.businessId}) = 1`,
    ),
    index("verification_documents_farmer_idx").on(t.farmerId),
    index("verification_documents_business_idx").on(t.businessId),
    index("verification_documents_status_idx").on(t.status),
  ],
);

export type VerificationDocument = typeof verificationDocuments.$inferSelect;
export type NewVerificationDocument = typeof verificationDocuments.$inferInsert;
