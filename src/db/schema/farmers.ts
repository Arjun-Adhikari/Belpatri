import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { verificationStatusEnum } from "./enums.ts";
import { users } from "./users.ts";

export const farmers = pgTable(
  "farmers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    farmName: text("farm_name").notNull(),
    description: text("description"),
    phone: text("phone"),
    region: text("region"),
    address: text("address"),
    verificationStatus: verificationStatusEnum("verification_status").notNull().default("pending"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("farmers_verification_status_idx").on(t.verificationStatus)],
);

export type Farmer = typeof farmers.$inferSelect;
export type NewFarmer = typeof farmers.$inferInsert;
