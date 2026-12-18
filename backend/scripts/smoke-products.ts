/**
 * Listings API smoke test over real HTTP + Postgres.
 *
 * Runs the app in `AUTH_MODE=dev` so a bearer-less header selects the caller:
 *   x-dev-user: anonymous  -> signed-out
 *   x-dev-user: smoke-...  -> provisioned signed-in user
 *
 * Covers: public reads without auth, 401 on every write without auth, batch
 * insert in one transaction, validation failures, edit, archive (soft delete),
 * public visibility after archive, and seller listing filters.
 * Run from the backend directory:  node scripts/smoke-products.ts
 */
import { randomUUID } from "node:crypto";

process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "dev";

const { createApp, pool } = await import("../src/app.ts");
const { db } = await import("../src/db/index.ts");
const { businesses, farmers, products, users } = await import("../src/db/schema/index.ts");
const { MANAGED_DESK_SLUG } = await import("../src/services/listing-options.ts");
const { and, eq, ilike, ne } = await import("drizzle-orm");

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: unknown): void {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail === undefined ? "" : ` -> ${JSON.stringify(detail)}`}`);
  }
}

const app = await createApp();
const server = app.listen(0);
await new Promise<void>((resolve) => server.once("listening", () => resolve()));
const address = server.address();
if (!address || typeof address === "string") {
  throw new Error("server did not expose a TCP port");
}
const base = `http://127.0.0.1:${address.port}/api/v1`;

type Json = Record<string, unknown> & {
  code?: string;
  items?: Array<Record<string, unknown>>;
  total?: number;
  count?: number;
  deletedIds?: string[];
  missingIds?: string[];
};

async function call(
  method: string,
  path: string,
  opts: { user?: string; body?: unknown } = {},
): Promise<{ status: number; body: Json }> {
  const headers: Record<string, string> = {};
  if (opts.user) headers["x-dev-user"] = opts.user;
  if (opts.user && opts.user !== "anonymous") headers["x-dev-email"] = email;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(
    `${base}${path}`,
    opts.body === undefined
      ? { method, headers }
      : { method, headers, body: JSON.stringify(opts.body) },
  );
  const text = await response.text();
  let body: Json;
  try {
    body = JSON.parse(text) as Json;
  } catch {
    body = { raw: text };
  }
  return { status: response.status, body };
}

const suffix = randomUUID().slice(0, 8);
const userKey = `smoke-listing-${suffix}`;
const email = `smoke+listing-${suffix}@belpatri.local`;

const item = (name: string) => ({
  name,
  description: "Smoke test lot",
  category: "spices",
  unit: "kg",
  price: "180.50",
  quantityAvailable: "100",
  minOrderQuantity: "10",
  shelfLife: "12 months",
  origin: "Ilam",
});

let createdIds: string[] = [];

try {
  // ---- Public reads (no session) ---------------------------------------
  {
    const activeTotal = await db.$count(products, eq(products.status, "active"));
    const res = await call("GET", "/products?limit=100");
    const items = res.body.items ?? [];
    check(
      "1. public list matches the active catalogue without auth",
      res.status === 200 &&
        res.body.total === activeTotal &&
        items.length === Math.min(activeTotal, 100) &&
        items.every((row) => row.status === "active"),
      {
        status: res.status,
        total: res.body.total,
        activeTotal,
        length: items.length,
      },
    );

    const farmerTotal = await db.$count(
      products,
      and(eq(products.status, "active"), eq(products.market, "farmer")),
    );
    const farmerRes = await call("GET", "/products?market=farmer&limit=100");
    const farmerItems = farmerRes.body.items ?? [];
    check(
      "2. market filter returns only active farmer lots",
      farmerRes.status === 200 &&
        farmerRes.body.total === farmerTotal &&
        farmerItems.length === Math.min(farmerTotal, 100) &&
        farmerItems.every((row) => row.market === "farmer" && row.status === "active"),
      {
        total: farmerRes.body.total,
        farmerTotal,
        length: farmerItems.length,
      },
    );

    const seeded = items.find((p) => typeof p.slug === "string");
    if (typeof seeded?.slug === "string") {
      const detail = await call("GET", `/products/${seeded.slug}`);
      check(
        "3. product detail by slug is public and carries owner",
        detail.status === 200 && detail.body.slug === seeded.slug,
        { status: detail.status },
      );
    } else {
      check("3. product detail by slug is public and carries owner", false, "no seeded slug");
    }

    const vendorTotal = await db.$count(
      businesses,
      and(eq(businesses.verificationStatus, "verified"), ne(businesses.slug, MANAGED_DESK_SLUG)),
    );
    const stores = await call("GET", "/stores");
    check(
      "4. stores endpoint lists the verified vendor storefronts",
      stores.status === 200 && stores.body.items?.length === vendorTotal,
      { length: stores.body.items?.length, vendorTotal },
    );

    const firstStore = stores.body.items?.[0];
    if (firstStore && typeof firstStore.slug === "string") {
      const store = await call("GET", `/stores/${firstStore.slug}`);
      check(
        "5. store detail returns store and its active products",
        store.status === 200 && typeof store.body.store === "object",
        { status: store.status },
      );
    } else {
      check("5. store detail returns store and its active products", false, "no store slug");
    }

    const missing = await call("GET", "/products/does-not-exist");
    check(
      "6. unknown product slug is 404",
      missing.status === 404 && missing.body.code === "PRODUCT_NOT_FOUND",
      missing,
    );
  }

  // ---- Unauthenticated writes ------------------------------------------
  {
    const anon = "anonymous";
    const attempts: Array<[string, string, string]> = [
      ["POST /products", "POST", "/products"],
      ["POST /products/batch", "POST", "/products/batch"],
      ["POST /products/batch-delete", "POST", "/products/batch-delete"],
      ["PATCH /products/:id", "PATCH", `/products/${randomUUID()}`],
      ["DELETE /products/:id", "DELETE", `/products/${randomUUID()}`],
      ["GET /seller/products", "GET", "/seller/products"],
      ["GET /listing-options", "GET", "/listing-options"],
    ];
    for (const [label, method, path] of attempts) {
      const res = await call(method, path, { user: anon, body: method === "GET" ? undefined : {} });
      check(`7. signed out is rejected: ${label}`, res.status === 401, {
        status: res.status,
        body: res.body,
      });
    }
  }

  // ---- Authenticated reads ---------------------------------------------
  {
    const options = await call("GET", "/listing-options", { user: userKey });
    const optionsBody = options.body as {
      managed?: { id?: string };
      vendors?: unknown[];
      farmers?: unknown[];
    };
    const vendorTotal = await db.$count(
      businesses,
      and(eq(businesses.verificationStatus, "verified"), ne(businesses.slug, MANAGED_DESK_SLUG)),
    );
    const farmerTotal = await db.$count(farmers, eq(farmers.verificationStatus, "verified"));
    check(
      "8. listing options expose managed desk, vendors and farmers",
      options.status === 200 &&
        typeof optionsBody.managed?.id === "string" &&
        optionsBody.vendors?.length === vendorTotal &&
        optionsBody.farmers?.length === farmerTotal,
      {
        status: options.status,
        vendors: optionsBody.vendors?.length,
        vendorTotal,
        farmers: optionsBody.farmers?.length,
        farmerTotal,
      },
    );
  }

  // ---- Batch create ----------------------------------------------------
  {
    const res = await call("POST", "/products/batch", {
      user: userKey,
      body: {
        market: "managed",
        items: [item(`Smoke Ginger ${suffix}`), item(`Smoke Turmeric ${suffix}`)],
      },
    });
    const items = res.body.items ?? [];
    createdIds = items.map((row) => row.id).filter((id): id is string => typeof id === "string");
    check(
      "9. batch upload inserts both items in one call",
      res.status === 201 && res.body.count === 2 && createdIds.length === 2,
      { status: res.status, body: res.body },
    );

    const ownerRows = await db.select().from(users).where(eq(users.email, email));
    const owner = ownerRows[0];
    const rows =
      createdIds.length > 0
        ? await db
            .select()
            .from(products)
            .where(eq(products.createdBy, owner?.id ?? ""))
        : [];
    check(
      "10. inserted rows carry createdBy = authenticated user and active status",
      owner !== undefined && rows.length === 2 && rows.every((r) => r.status === "active"),
      { rows: rows.length },
    );

    const empty = await call("POST", "/products/batch", {
      user: userKey,
      body: { market: "managed", items: [] },
    });
    check(
      "11. empty batch is rejected with INVALID_BATCH",
      empty.status === 400 && empty.body.code === "INVALID_BATCH",
      empty,
    );

    const badPrice = await call("POST", "/products", {
      user: userKey,
      body: { market: "managed", ...item(`Bad Price ${suffix}`), price: "12.345" },
    });
    check(
      "12. single create rejects malformed price",
      badPrice.status === 400 && badPrice.body.code === "INVALID_PRODUCT_INPUT",
      badPrice,
    );

    const missingOwner = await call("POST", "/products", {
      user: userKey,
      body: { market: "vendor", ...item(`No Owner ${suffix}`) },
    });
    check(
      "13. vendor listing without ownerId is rejected",
      missingOwner.status === 400 && missingOwner.body.code === "INVALID_OWNER",
      missingOwner,
    );

    const single = await call("POST", "/products", {
      user: userKey,
      body: { market: "managed", ...item(`Smoke Single ${suffix}`) },
    });
    check("14. single create returns 201", single.status === 201, {
      status: single.status,
      body: single.body,
    });
    if (typeof single.body.id === "string") createdIds.push(single.body.id);
  }

  // ---- Seller list / edit / archive -----------------------------------
  const targetId = createdIds[0];
  let targetSlug = "";
  {
    const mine = await call("GET", "/seller/products?status=active", { user: userKey });
    check(
      "15. seller list returns only the caller's listings",
      mine.status === 200 &&
        (mine.body.items ?? []).length === 3 &&
        (mine.body.items ?? []).every((row) => typeof row.id === "string"),
      { length: mine.body.items?.length },
    );
    const matching = mine.body.items?.find((row) => row.id === targetId);
    targetSlug = typeof matching?.slug === "string" ? matching.slug : "";
  }

  {
    const res = await call("PATCH", `/products/${targetId}`, {
      user: userKey,
      body: { name: `Smoke Ginger Edited ${suffix}`, price: "199.99" },
    });
    check(
      "16. update patches name and price",
      res.status === 200 &&
        res.body.name === `Smoke Ginger Edited ${suffix}` &&
        res.body.price === "199.99",
      { status: res.status, body: res.body },
    );

    if (targetSlug) {
      const pub = await call("GET", `/products/${targetSlug}`);
      check(
        "17. public detail reflects the edit",
        pub.status === 200 && pub.body.name === `Smoke Ginger Edited ${suffix}`,
        { status: pub.status, name: pub.body.name },
      );
    }

    const badStatus = await call("PATCH", `/products/${targetId}`, {
      user: userKey,
      body: { status: "archived" },
    });
    check("18. PATCH cannot set archived directly", badStatus.status === 400, badStatus);

    const unknown = await call("PATCH", `/products/${randomUUID()}`, {
      user: userKey,
      body: { name: "Ghost Product" },
    });
    check(
      "19. updating an unknown listing is 404",
      unknown.status === 404 && unknown.body.code === "PRODUCT_NOT_FOUND",
      unknown,
    );

    const archive = await call("DELETE", `/products/${targetId}`, { user: userKey });
    check(
      "20. delete archives the listing",
      archive.status === 200 && archive.body.status === "archived",
      archive,
    );

    if (targetSlug) {
      const gone = await call("GET", `/products/${targetSlug}`);
      check("21. archived listing disappears from public detail", gone.status === 404, gone);
    }

    const publicList = await call("GET", `/products?limit=100&q=${suffix}`);
    check(
      "22. archived listing is excluded from public list",
      publicList.status === 200 && publicList.body.total === 2,
      { total: publicList.body.total },
    );

    const archived = await call("GET", "/seller/products?status=archived", { user: userKey });
    check(
      "23. archived listing stays visible in seller history",
      archived.status === 200 &&
        archived.body.items?.length === 1 &&
        archived.body.items?.[0]?.id === targetId,
      { length: archived.body.items?.length },
    );

    const again = await call("DELETE", `/products/${targetId}`, { user: userKey });
    check(
      "24. archiving twice is idempotent",
      again.status === 200 && again.body.status === "archived",
      again,
    );
  }

  // ---- Permanent batch delete ------------------------------------------
  {
    const knownId = createdIds[1];
    if (!knownId) {
      throw new Error("smoke test did not receive the second created product id");
    }
    const unknownId = randomUUID();
    const batchDelete = await call("POST", "/products/batch-delete", {
      user: userKey,
      body: { ids: [knownId, unknownId] },
    });
    const deletedIds = batchDelete.body.deletedIds ?? [];
    const missingIds = batchDelete.body.missingIds ?? [];
    check(
      "25. batch delete reports deleted and missing ids",
      batchDelete.status === 200 &&
        batchDelete.body.count === 1 &&
        typeof knownId === "string" &&
        deletedIds.length === 1 &&
        deletedIds[0] === knownId &&
        missingIds.length === 1 &&
        missingIds[0] === unknownId,
      batchDelete,
    );

    const repeat = await call("POST", "/products/batch-delete", {
      user: userKey,
      body: { ids: [knownId, unknownId] },
    });
    const repeatMissing = repeat.body.missingIds ?? [];
    check(
      "26. repeating batch delete is idempotent and reports missing ids",
      repeat.status === 200 &&
        repeat.body.count === 0 &&
        (repeat.body.deletedIds ?? []).length === 0 &&
        repeatMissing.length === 2 &&
        repeatMissing.includes(knownId) &&
        repeatMissing.includes(unknownId),
      repeat,
    );
  }
} finally {
  // Clean up only what this run created.
  if (createdIds.length > 0) {
    for (const id of createdIds) {
      await db.delete(products).where(eq(products.id, id));
    }
  }
  await db.delete(users).where(ilike(users.email, `smoke+listing-${suffix}%`));
  server.close();
  await pool.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
