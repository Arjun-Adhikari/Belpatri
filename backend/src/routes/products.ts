import type { Request, Response } from "express";
import { resolveListingOwner } from "../services/listing-options.ts";
import {
  assertCanCreateListing,
  assertCanMutateListing,
  requireListingActor,
} from "../services/listing-policy.ts";
import {
  archiveListing,
  createListing,
  createListingsBatch,
  deleteListings,
  getListingAccessInfo,
  getListingAccessInfos,
  listSellerListings,
  updateListing,
} from "../services/products.ts";
import {
  bulkDeleteSchema,
  createListingSchema,
  idParamSchema,
  parseBatchInput,
  parseInput,
  sellerListQuerySchema,
  updateListingSchema,
} from "../validation/products.ts";

/** Authenticated listing writes + the caller's own listing list. */

export async function sellerProductsHandler(req: Request, res: Response): Promise<void> {
  const actor = requireListingActor(req);
  const query = parseInput(sellerListQuerySchema, req.query, "INVALID_LISTING_QUERY");
  const items = await listSellerListings({ createdBy: actor.id, status: query.status });
  res.json({ items });
}

export async function createListingHandler(req: Request, res: Response): Promise<void> {
  const actor = requireListingActor(req);
  assertCanCreateListing(actor);

  const body = parseInput(createListingSchema, req.body);
  const owner = await resolveListingOwner(body.market, body.ownerId);
  const product = await createListing({
    market: body.market,
    owner,
    input: body,
    createdBy: actor.id,
  });
  res.status(201).json(product);
}

export async function createListingBatchHandler(req: Request, res: Response): Promise<void> {
  const actor = requireListingActor(req);
  assertCanCreateListing(actor);

  const body = parseBatchInput(req.body);
  const owner = await resolveListingOwner(body.market, body.ownerId);
  const items = await createListingsBatch({
    market: body.market,
    owner,
    inputs: body.items,
    createdBy: actor.id,
  });
  res.status(201).json({ items, count: items.length });
}

export async function updateListingHandler(req: Request, res: Response): Promise<void> {
  const actor = requireListingActor(req);
  const id = parseInput(idParamSchema, req.params.id);
  const body = parseInput(updateListingSchema, req.body);

  const access = await getListingAccessInfo(id);
  assertCanMutateListing(actor, access);
  const product = await updateListing(id, body);
  res.json(product);
}

export async function archiveListingHandler(req: Request, res: Response): Promise<void> {
  const actor = requireListingActor(req);
  const id = parseInput(idParamSchema, req.params.id);

  const access = await getListingAccessInfo(id);
  assertCanMutateListing(actor, access);
  const product = await archiveListing(id);
  res.json(product);
}

/**
 * Permanent bulk delete used by the catalogue's Select-to-delete bar.
 * Every id goes through the same mutation policy as single updates, so future
 * ownership rules only need to change `listing-policy.ts`.
 */
export async function deleteListingsBatchHandler(req: Request, res: Response): Promise<void> {
  const actor = requireListingActor(req);
  const body = parseInput(bulkDeleteSchema, req.body);
  const requestedIds = [...new Set(body.ids)];

  const rows = await getListingAccessInfos(requestedIds);
  for (const row of rows) {
    assertCanMutateListing(actor, row);
  }

  const deletedIds = await deleteListings(rows.map((row) => row.id));
  const deletedIdSet = new Set(deletedIds);
  const missingIds = requestedIds.filter((id) => !deletedIdSet.has(id));
  res.json({ deletedIds, missingIds, count: deletedIds.length });
}
