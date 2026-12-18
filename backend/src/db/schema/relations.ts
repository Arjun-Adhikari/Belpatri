import { relations } from "drizzle-orm";
import { authIdentities } from "./auth-identities.ts";
import { businesses } from "./businesses.ts";
import { farmers } from "./farmers.ts";
import { products } from "./products.ts";
import { users } from "./users.ts";
import { verificationDocuments } from "./verification-documents.ts";

export const usersRelations = relations(users, ({ one, many }) => ({
  farmer: one(farmers, { fields: [users.id], references: [farmers.userId] }),
  business: one(businesses, { fields: [users.id], references: [businesses.userId] }),
  identities: many(authIdentities),
}));

export const authIdentitiesRelations = relations(authIdentities, ({ one }) => ({
  user: one(users, { fields: [authIdentities.userId], references: [users.id] }),
}));

export const farmersRelations = relations(farmers, ({ one, many }) => ({
  user: one(users, { fields: [farmers.userId], references: [users.id] }),
  products: many(products),
  documents: many(verificationDocuments),
}));

export const businessesRelations = relations(businesses, ({ one, many }) => ({
  user: one(users, { fields: [businesses.userId], references: [users.id] }),
  products: many(products),
  documents: many(verificationDocuments),
}));

export const productsRelations = relations(products, ({ one }) => ({
  farmer: one(farmers, { fields: [products.farmerId], references: [farmers.id] }),
  business: one(businesses, { fields: [products.businessId], references: [businesses.id] }),
  creator: one(users, { fields: [products.createdBy], references: [users.id] }),
}));

export const verificationDocumentsRelations = relations(verificationDocuments, ({ one }) => ({
  farmer: one(farmers, {
    fields: [verificationDocuments.farmerId],
    references: [farmers.id],
  }),
  business: one(businesses, {
    fields: [verificationDocuments.businessId],
    references: [businesses.id],
  }),
  reviewer: one(users, {
    fields: [verificationDocuments.reviewedBy],
    references: [users.id],
  }),
}));
