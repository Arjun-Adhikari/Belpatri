import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { businessTypeEnum, verificationStatusEnum } from "./enums.ts";
import { users } from "./users.ts";

export const businesses = pgTable(
  "businesses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    type: businessTypeEnum("type").notNull().default("other"),
    description: text("description"),
    phone: text("phone"),
    region: text("region"),
    address: text("address"),
    licenseNo: text("license_no"),
    leadTime: text("lead_time"),
    minOrder: text("min_order"),
    verificationStatus: verificationStatusEnum("verification_status").notNull().default("pending"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("businesses_verification_status_idx").on(t.verificationStatus)],
);

export type Business = typeof businesses.$inferSelect;
export type NewBusiness = typeof businesses.$inferInsert;
