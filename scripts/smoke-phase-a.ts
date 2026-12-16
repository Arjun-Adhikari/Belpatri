/**
 * Phase A smoke test.
 * Run from the backend directory:  node scripts/smoke-phase-a.ts
 * Uses the real database from DATABASE_URL and cleans up after itself.
 */
import { eq, ilike } from "drizzle-orm";
import { db, pool } from "../src/db/index.ts";
import {
  businesses,
  farmers,
  products,
  users,
  verificationDocuments,
} from "../src/db/schema/index.ts";
import { AppError, pgErrorCode } from "../src/errors.ts";
import { createProduct, type ListProductsInput, listProducts } from "../src/services/products.ts";
import { resolveSeller } from "../src/services/sellers.ts";
import { verifyProfile } from "../src/services/verification.ts";

let passed = 0;
let failed = 0;

function ok(name: string) {
  passed += 1;
  console.log(`PASS  ${name}`);
}

function fail(name: string, detail?: unknown) {
  failed += 1;
  console.error(`FAIL  ${name}`, detail ?? "");
}

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) ok(name);
  else fail(name, detail);
}

async function expectAppError(name: string, fn: () => Promise<unknown>, code: string) {
  try {
    await fn();
    fail(name, `expected AppError ${code}, but the call succeeded`);
  } catch (err) {
    if (err instanceof AppError && err.code === code) ok(name);
    else fail(name, err);
  }
}

async function expectPgCode(name: string, fn: () => Promise<unknown>, code: string) {
  try {
    await fn();
    fail(name, `expected pg code ${code}, but the call succeeded`);
  } catch (err) {
    if (pgErrorCode(err) === code) ok(name);
    else fail(name, err);
  }
}

async function createUser(email: string, role: "customer" | "admin" = "customer") {
  const [row] = await db.insert(users).values({ email, name: email, role }).returning();
  if (!row) throw new Error(`could not create user ${email}`);
  return row;
}

async function main() {
  // Clean slate for previous runs
  await db.delete(users).where(ilike(users.email, "smoke+%"));

  const admin = await createUser("smoke+admin@example.com", "admin");
  const farmerUser = await createUser("smoke+farmer@example.com");
  const vendorUser = await createUser("smoke+vendor@example.com");
  const nobody = await createUser("smoke+nobody@example.com");

  const [farmer] = await db
    .insert(farmers)
    .values({ userId: farmerUser.id, farmName: "Smoke Farm", region: "Bagmati" })
    .returning();
  const [vendor] = await db
    .insert(businesses)
    .values({
      userId: vendorUser.id,
      name: "Smoke Traders",
      slug: "smoke-traders",
      type: "wholesaler",
    })
    .returning();
  if (!farmer || !vendor) throw new Error("could not create profiles");

  // 1. pending farmer cannot publish
  await expectAppError(
    "1. pending farmer is blocked from publishing",
    () =>
      createProduct({
        userId: farmerUser.id,
        sellerType: "farmer",
        input: { name: "Pending Tomatoes", unit: "kg", price: "50.00" },
      }),
    "SELLER_NOT_VERIFIED",
  );

  // 11. non-admin cannot verify
  await expectAppError(
    "11. non-admin cannot verify a profile",
    () =>
      verifyProfile({ profileType: "farmer", profileId: farmer.id, adminUserId: farmerUser.id }),
    "NOT_ADMIN",
  );

  // admin verification
  const verifiedFarmer = await verifyProfile({
    profileType: "farmer",
    profileId: farmer.id,
    adminUserId: admin.id,
  });
  check(
    "    admin verification sets status/verifiedAt/verifiedBy",
    verifiedFarmer.verificationStatus === "verified" &&
      verifiedFarmer.verifiedAt !== null &&
      verifiedFarmer.verifiedBy === admin.id,
    verifiedFarmer,
  );

  // 2. verified farmer publishes
  const farmerProduct = await createProduct({
    userId: farmerUser.id,
    sellerType: "farmer",
    input: {
      name: "Smoke Tomatoes",
      unit: "kg",
      price: "80.00",
      quantityAvailable: "120.500",
      category: "vegetables",
      status: "active",
    },
  });
  check(
    "2. verified farmer product has farmerId and no businessId",
    farmerProduct.farmerId === farmer.id && farmerProduct.businessId === null,
    farmerProduct,
  );
  check("    currency defaults to NPR", farmerProduct.currency === "NPR", farmerProduct.currency);

  // 3. verified vendor publishes
  await verifyProfile({ profileType: "vendor", profileId: vendor.id, adminUserId: admin.id });
  const vendorProduct = await createProduct({
    userId: vendorUser.id,
    sellerType: "vendor",
    input: { name: "Smoke Tomatoes", unit: "kg", price: "95.50", status: "active" },
  });
  check(
    "3. verified vendor product has businessId and no farmerId",
    vendorProduct.businessId === vendor.id && vendorProduct.farmerId === null,
    vendorProduct,
  );

  // 7. per-seller slug indexes: same slug across sellers is allowed, same seller is not
  const [sharedA] = await db
    .insert(products)
    .values({
      name: "Shared Slug",
      slug: "shared-slug",
      market: "farmer",
      unit: "kg",
      price: "10.00",
      farmerId: farmer.id,
    })
    .returning();
  const [sharedB] = await db
    .insert(products)
    .values({
      name: "Shared Slug",
      slug: "shared-slug",
      market: "vendor",
      unit: "kg",
      price: "10.00",
      businessId: vendor.id,
    })
    .returning();
  check(
    "7. same slug is allowed across different sellers",
    sharedA?.slug === "shared-slug" && sharedB?.slug === "shared-slug",
    { farmer: sharedA?.slug, vendor: sharedB?.slug },
  );

  await expectPgCode(
    "7b. same slug for the same seller is rejected",
    () =>
      db.insert(products).values({
        name: "Shared Slug Duplicate",
        slug: "shared-slug",
        market: "farmer",
        unit: "kg",
        price: "10.00",
        farmerId: farmer.id,
      }),
    "23505",
  );

  // 6. the id-derived suffix makes every slug unique per product (no retry loop)
  const farmerProduct2 = await createProduct({
    userId: farmerUser.id,
    sellerType: "farmer",
    input: { name: "Smoke Tomatoes", unit: "kg", price: "85.00" },
  });
  check(
    "6. same name yields distinct per-product slugs",
    farmerProduct2.slug !== farmerProduct.slug &&
      farmerProduct.slug.startsWith("smoke-tomatoes-") &&
      farmerProduct2.slug.startsWith("smoke-tomatoes-"),
    { first: farmerProduct.slug, second: farmerProduct2.slug },
  );

  // 4. both owners -> CHECK violation
  await expectPgCode(
    "4. product with both owners violates the CHECK",
    () =>
      db.insert(products).values({
        name: "Both Owners",
        slug: "both-owners",
        market: "farmer",
        unit: "kg",
        price: "10.00",
        farmerId: farmer.id,
        businessId: vendor.id,
      }),
    "23514",
  );

  // 4b. no owner -> CHECK violation
  await expectPgCode(
    "4b. product with no owner violates the CHECK",
    () =>
      db.insert(products).values({
        name: "No Owner",
        slug: "no-owner",
        market: "vendor",
        unit: "kg",
        price: "10.00",
      }),
    "23514",
  );

  // 5. negative price -> CHECK violation
  await expectPgCode(
    "5. negative price violates the CHECK",
    () =>
      db.insert(products).values({
        name: "Negative Price",
        slug: "negative-price",
        market: "farmer",
        unit: "kg",
        price: "-1.00",
        farmerId: farmer.id,
      }),
    "23514",
  );

  // 5b. negative quantity -> CHECK violation
  await expectPgCode(
    "5b. negative quantity violates the CHECK",
    () =>
      db.insert(products).values({
        name: "Negative Qty",
        slug: "negative-qty",
        market: "farmer",
        unit: "kg",
        price: "1.00",
        quantityAvailable: "-5",
        farmerId: farmer.id,
      }),
    "23514",
  );

  // 5c. service-level price validation
  await expectAppError(
    "5c. service rejects a malformed price before hitting the DB",
    () =>
      createProduct({
        userId: farmerUser.id,
        sellerType: "farmer",
        input: { name: "Bad Price", unit: "kg", price: "12.345" },
      }),
    "INVALID_PRICE",
  );

  // 8. case-insensitive email uniqueness
  await createUser("smoke+case@example.com");
  await expectPgCode(
    "8. email uniqueness is case-insensitive",
    () => createUser("SMOKE+CASE@example.com"),
    "23505",
  );

  // 9. relations resolve to the right owner
  const withRelations = await db.query.products.findFirst({
    where: eq(products.id, farmerProduct.id),
    with: { farmer: true, business: true },
  });
  check(
    "9. relations resolve farmer and leave business null",
    withRelations?.farmer?.id === farmer.id && withRelations.business === null,
    withRelations,
  );

  const listed = await listProducts({ scope: "all", limit: 100 });
  check(
    "9b. listProducts returns both owners with relations",
    listed.some((p) => p.farmer?.id === farmer.id) &&
      listed.some((p) => p.business?.id === vendor.id),
    listed.length,
  );

  // 9c. public scope must not leak drafts; seller scope may read its own drafts
  check(
    "9c. public catalog excludes draft products",
    listed.every((p) => p.status === "active") && !listed.some((p) => p.id === sharedA?.id),
    listed.map((p) => p.status),
  );
  const farmerDrafts = await listProducts({
    scope: "seller",
    sellerType: "farmer",
    userId: farmerUser.id,
    status: "draft",
  });
  check(
    "9d. seller scope can read its own drafts",
    farmerDrafts.some((p) => p.id === sharedA?.id),
    farmerDrafts.map((p) => p.slug),
  );

  // 10. updated_at trigger
  await new Promise((resolve) => setTimeout(resolve, 20));
  await db
    .update(products)
    .set({ name: "Smoke Tomatoes (updated)" })
    .where(eq(products.id, farmerProduct.id));
  const [reread] = await db.select().from(products).where(eq(products.id, farmerProduct.id));
  check(
    "10. updated_at trigger advances the timestamp",
    reread !== undefined && new Date(reread.updatedAt) > new Date(farmerProduct.updatedAt),
    { before: farmerProduct.updatedAt, after: reread?.updatedAt },
  );

  // 12. missing profile
  await expectAppError(
    "12. user without a profile gets SELLER_PROFILE_NOT_FOUND",
    () => resolveSeller(nobody.id, "vendor"),
    "SELLER_PROFILE_NOT_FOUND",
  );

  // 12b. untyped callers cannot bypass the scope union
  await expectAppError(
    "12b. listProducts rejects a missing scope instead of listing everything",
    () => listProducts({ sellerType: "farmer" } as unknown as ListProductsInput),
    "INVALID_SCOPE",
  );
  await expectAppError(
    "12c. listProducts rejects scope 'seller' without userId",
    () => listProducts({ scope: "seller" } as unknown as ListProductsInput),
    "INVALID_FILTER",
  );

  // 13. KYC document subject constraints
  await expectPgCode(
    "13. KYC document with no subject violates the CHECK",
    () =>
      db
        .insert(verificationDocuments)
        .values({ docType: "citizenship", fileUrl: "https://example.com/none.pdf" }),
    "23514",
  );

  await expectPgCode(
    "13b. KYC document with both subjects violates the CHECK",
    () =>
      db.insert(verificationDocuments).values({
        docType: "citizenship",
        fileUrl: "https://example.com/both.pdf",
        farmerId: farmer.id,
        businessId: vendor.id,
      }),
    "23514",
  );

  const [document] = await db
    .insert(verificationDocuments)
    .values({
      farmerId: farmer.id,
      docType: "land_ownership",
      fileUrl: "https://example.com/land.pdf",
    })
    .returning();
  const documentWithRelations =
    document === undefined
      ? undefined
      : await db.query.verificationDocuments.findFirst({
          where: eq(verificationDocuments.id, document.id),
          with: { farmer: true, business: true, reviewer: true },
        });
  check(
    "13c. KYC document attaches to a farmer and resolves its relation",
    documentWithRelations?.farmer?.id === farmer.id &&
      documentWithRelations.business === null &&
      documentWithRelations.reviewer === null,
    documentWithRelations,
  );

  // cleanup (cascade removes profiles, products, documents)
  const cleanup = await db.delete(users).where(ilike(users.email, "smoke+%"));
  console.log(`cleanup: removed ${cleanup.rowCount ?? 0} smoke users`);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

try {
  await main();
} catch (err) {
  console.error("SMOKE RUN ABORTED", err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
