/**
 * Seeds the marketplace catalogue from `scripts/catalogue-seed.json`.
 *
 * Run from the backend directory:  node scripts/seed-catalogue.ts
 * Idempotent: every row has a deterministic id derived from its natural key, so
 * running it again inserts nothing and never duplicates owners or products.
 *
 * Owner accounts created here are placeholder users with no `auth_identities`
 * row - they satisfy foreign keys and cannot sign in.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { db, pool } from "../src/db/index.ts";
import { businesses, farmers, products, users } from "../src/db/schema/index.ts";
import type { NewProduct } from "../src/db/schema/products.ts";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type SeedBusiness = {
  key: string;
  slug: string;
  name: string;
  type: "wholesaler";
  description: string;
  address: string;
  region: string;
  licenseNo?: string;
  leadTime?: string;
  minOrder?: string;
};

type SeedFarmer = {
  key: string;
  personName: string;
  farmName: string;
  village: string;
};

type SeedProduct = {
  key: string;
  slug: string;
  owner: { type: "business" | "farmer"; key: string };
  market: "managed" | "vendor" | "farmer";
  name: string;
  description: string;
  category: string;
  unit: "kg" | "litre" | "quintal";
  price: string;
  quantityAvailable: string;
  minOrderQuantity: string;
  harvestBatch: string;
  moisture: string;
  shelfLife: string;
  origin: string;
};

type CatalogueSeed = {
  managedDesk: Omit<SeedBusiness, "key">;
  vendors: SeedBusiness[];
  farmers: SeedFarmer[];
  products: SeedProduct[];
};

const seed = JSON.parse(
  readFileSync(new URL("./catalogue-seed.json", import.meta.url), "utf8"),
) as CatalogueSeed;

/** Deterministic UUID-shaped id so reruns are pure lookups by primary key. */
function stableUuid(key: string): string {
  const hash = createHash("md5").update(`belpatri-seed:${key}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

const ownerUserId = (ownerKey: string) => stableUuid(`user:${ownerKey}`);
const ownerEmail = (ownerKey: string) => `seed+${ownerKey}@belpatri.local`;
const businessId = (ownerKey: string) => stableUuid(`business:${ownerKey}`);
const farmerId = (ownerKey: string) => stableUuid(`farmer:${ownerKey}`);

async function ensureUser(
  tx: Tx,
  ownerKey: string,
  name: string,
): Promise<{ id: string; created: boolean }> {
  const id = ownerUserId(ownerKey);
  const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.id, id));
  if (existing) {
    return { id: existing.id, created: false };
  }
  await tx.insert(users).values({
    id,
    email: ownerEmail(ownerKey),
    name,
    role: "seller",
  });
  return { id, created: true };
}

async function ensureBusinessProfile(
  tx: Tx,
  ownerKey: string,
  values: Omit<SeedBusiness, "key" | "slug"> & { slug: string },
): Promise<{ id: string; created: boolean }> {
  const id = businessId(ownerKey);
  const [existing] = await tx
    .select({ id: businesses.id })
    .from(businesses)
    .where(eq(businesses.id, id));
  if (existing) {
    return { id: existing.id, created: false };
  }

  const user = await ensureUser(tx, ownerKey, values.name);
  await tx.insert(businesses).values({
    id,
    userId: user.id,
    name: values.name,
    slug: values.slug,
    type: values.type,
    description: values.description,
    region: values.region,
    address: values.address,
    licenseNo: values.licenseNo ?? null,
    leadTime: values.leadTime ?? null,
    minOrder: values.minOrder ?? null,
    verificationStatus: "verified",
    verifiedAt: new Date(),
  });
  return { id, created: true };
}

async function ensureFarmerProfile(
  tx: Tx,
  values: SeedFarmer,
): Promise<{ id: string; created: boolean }> {
  const id = farmerId(values.key);
  const [existing] = await tx.select({ id: farmers.id }).from(farmers).where(eq(farmers.id, id));
  if (existing) {
    return { id: existing.id, created: false };
  }

  const user = await ensureUser(tx, values.key, values.personName);
  await tx.insert(farmers).values({
    id,
    userId: user.id,
    farmName: values.farmName,
    region: values.village,
    address: values.village,
    verificationStatus: "verified",
    verifiedAt: new Date(),
  });
  return { id, created: true };
}

async function ensureProduct(
  tx: Tx,
  product: SeedProduct,
  owner: { type: "business" | "farmer"; id: string },
): Promise<boolean> {
  const id = stableUuid(`product:${product.key}`);
  const [existing] = await tx.select({ id: products.id }).from(products).where(eq(products.id, id));
  if (existing) {
    return false;
  }

  const values: NewProduct = {
    id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    category: product.category,
    market: product.market,
    unit: product.unit,
    price: product.price,
    currency: "NPR",
    quantityAvailable: product.quantityAvailable,
    minOrderQuantity: product.minOrderQuantity,
    harvestBatch: product.harvestBatch,
    moisture: product.moisture,
    shelfLife: product.shelfLife,
    origin: product.origin,
    imageUrl: null,
    status: "active",
    farmerId: owner.type === "farmer" ? owner.id : null,
    businessId: owner.type === "business" ? owner.id : null,
    createdBy: null,
  };
  await tx.insert(products).values(values);
  return true;
}

async function main(): Promise<void> {
  const summary = await db.transaction(async (tx) => {
    const owners = new Map<string, { type: "business" | "farmer"; id: string }>();

    const desk = await ensureBusinessProfile(tx, "managed-desk", {
      slug: seed.managedDesk.slug,
      name: seed.managedDesk.name,
      type: seed.managedDesk.type,
      description: seed.managedDesk.description,
      address: seed.managedDesk.address,
      region: seed.managedDesk.region,
    });
    owners.set("managed-desk", { type: "business", id: desk.id });

    let vendorsCreated = 0;
    for (const vendor of seed.vendors) {
      const row = await ensureBusinessProfile(tx, vendor.key, vendor);
      owners.set(vendor.key, { type: "business", id: row.id });
      if (row.created) vendorsCreated += 1;
    }

    let farmersCreated = 0;
    for (const farmer of seed.farmers) {
      const row = await ensureFarmerProfile(tx, farmer);
      owners.set(farmer.key, { type: "farmer", id: row.id });
      if (row.created) farmersCreated += 1;
    }

    let productsCreated = 0;
    for (const product of seed.products) {
      const owner = owners.get(product.owner.key);
      if (!owner) {
        throw new Error(
          `seed product "${product.key}" references unknown owner "${product.owner.key}"`,
        );
      }
      if (owner.type !== product.owner.type) {
        throw new Error(
          `seed product "${product.key}" owner type mismatch (${product.owner.type} vs ${owner.type})`,
        );
      }
      if (await ensureProduct(tx, product, owner)) {
        productsCreated += 1;
      }
    }

    return {
      deskCreated: desk.created,
      vendorsCreated,
      farmersCreated,
      productsCreated,
      totals: {
        vendors: seed.vendors.length,
        farmers: seed.farmers.length,
        products: seed.products.length,
      },
    };
  });

  console.log(JSON.stringify(summary, null, 2));
}

main()
  .catch((err) => {
    console.error("[seed] failed:", err);
    process.exitCode = 1;
  })
  .finally(() => {
    void pool.end();
  });
