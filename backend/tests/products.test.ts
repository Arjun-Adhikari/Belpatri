import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AppError } from "../src/errors.ts";
import { requireListingActor } from "../src/services/listing-policy.ts";
import {
  bulkDeleteSchema,
  createBatchSchema,
  createItemSchema,
  createListingSchema,
  listQuerySchema,
  MAX_BATCH_SIZE,
  parseBatchInput,
  parseInput,
  updateListingSchema,
} from "../src/validation/products.ts";

const validItem = {
  name: "Fresh Ginger",
  category: "spices",
  unit: "kg",
  price: "180.50",
  minOrderQuantity: "10",
};

function expectCode(fn: () => unknown, code: string): void {
  try {
    fn();
    assert.fail(`expected AppError ${code}`);
  } catch (err) {
    assert.ok(err instanceof AppError, `expected AppError, got ${String(err)}`);
    assert.equal(err.code, code);
  }
}

describe("product validation", () => {
  it("accepts a minimal listing item and defaults omitted text to null", () => {
    const parsed = parseInput(createItemSchema, validItem);
    assert.equal(parsed.name, "Fresh Ginger");
    assert.equal(parsed.price, "180.50");
    assert.equal(parsed.description, undefined);
  });

  it("normalizes blank optional text and numeric inputs", () => {
    const parsed = parseInput(createItemSchema, {
      ...validItem,
      price: 180.5,
      quantityAvailable: 40,
      description: "   ",
      origin: "  Ilam  ",
    });
    assert.equal(parsed.price, "180.5");
    assert.equal(parsed.quantityAvailable, "40");
    assert.equal(parsed.description, null);
    assert.equal(parsed.origin, "Ilam");
  });

  it("rejects bad prices, quantities and short names", () => {
    expectCode(
      () => parseInput(createItemSchema, { ...validItem, price: "12.345" }),
      "INVALID_PRODUCT_INPUT",
    );
    expectCode(
      () => parseInput(createItemSchema, { ...validItem, price: "-1" }),
      "INVALID_PRODUCT_INPUT",
    );
    expectCode(
      () => parseInput(createItemSchema, { ...validItem, minOrderQuantity: "1.2345" }),
      "INVALID_PRODUCT_INPUT",
    );
    expectCode(
      () => parseInput(createItemSchema, { ...validItem, name: "x" }),
      "INVALID_PRODUCT_INPUT",
    );
  });

  it("validates market, unit and owner wiring on a single create", () => {
    const parsed = parseInput(createListingSchema, {
      ...validItem,
      market: "vendor",
      ownerId: "03e6c128-6600-44ec-9441-bb0da13b5c4a",
    });
    assert.equal(parsed.market, "vendor");
    expectCode(
      () => parseInput(createListingSchema, { ...validItem, market: "retail" }),
      "INVALID_PRODUCT_INPUT",
    );
    expectCode(
      () => parseInput(createListingSchema, { ...validItem, market: "vendor", unit: "ton" }),
      "INVALID_PRODUCT_INPUT",
    );
  });

  it("maps batch size violations to INVALID_BATCH", () => {
    expectCode(() => parseBatchInput({ market: "managed", items: [] }), "INVALID_BATCH");
    expectCode(
      () =>
        parseBatchInput({
          market: "managed",
          items: Array.from({ length: MAX_BATCH_SIZE + 1 }, () => validItem),
        }),
      "INVALID_BATCH",
    );
    expectCode(
      () => parseBatchInput({ market: "managed", items: [{ ...validItem, price: "abc" }] }),
      "INVALID_PRODUCT_INPUT",
    );
    assert.equal(
      createBatchSchema.safeParse({ market: "managed", items: [validItem] }).success,
      true,
    );
  });

  it("requires at least one field on update and blocks status archived", () => {
    assert.equal(updateListingSchema.safeParse({}).success, false);
    assert.equal(updateListingSchema.safeParse({ status: "archived" }).success, false);
    assert.equal(updateListingSchema.safeParse({ status: "active" }).success, true);
    assert.equal(updateListingSchema.safeParse({ name: "New Name" }).success, true);
  });

  it("coerces list query pagination and rejects out-of-range limits", () => {
    const parsed = parseInput(listQuerySchema, { limit: "20", offset: "5", market: "farmer" });
    assert.equal(parsed.limit, 20);
    assert.equal(parsed.offset, 5);
    expectCode(
      () => parseInput(listQuerySchema, { limit: "500" }, "INVALID_LISTING_QUERY"),
      "INVALID_LISTING_QUERY",
    );
  });

  it("validates bulk delete ids and caps the batch size", () => {
    const id = "03e6c128-6600-44ec-9441-bb0da13b5c4a";
    const parsed = parseInput(bulkDeleteSchema, { ids: [id] });
    assert.deepEqual(parsed.ids, [id]);
    expectCode(() => parseInput(bulkDeleteSchema, { ids: [] }), "INVALID_PRODUCT_INPUT");
    expectCode(
      () => parseInput(bulkDeleteSchema, { ids: ["not-a-uuid"] }),
      "INVALID_PRODUCT_INPUT",
    );
    expectCode(
      () =>
        parseInput(bulkDeleteSchema, {
          ids: Array.from({ length: MAX_BATCH_SIZE + 1 }, () => id),
        }),
      "INVALID_PRODUCT_INPUT",
    );
  });
});

describe("listing policy", () => {
  it("rejects a request without an authenticated actor", () => {
    expectCode(() => requireListingActor({} as never), "UNAUTHENTICATED");
  });

  it("returns the authenticated actor for the route layer", () => {
    const actor = requireListingActor({
      currentUser: { id: "u1", email: null, name: null, role: "customer" },
    } as never);
    assert.deepEqual(actor, { id: "u1", role: "customer" });
  });
});
