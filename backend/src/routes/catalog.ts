import type { Request, Response } from "express";
import { AppError } from "../errors.ts";
import { getListingOptions } from "../services/listing-options.ts";
import { getPublicListingBySlug, listPublicListings } from "../services/products.ts";
import { getStoreBySlug, listStores } from "../services/stores.ts";
import {
  listQuerySchema,
  parseInput,
  slugParamSchema,
  storeQuerySchema,
} from "../validation/products.ts";

/** Public catalogue reads. None of these require a session. */

export async function listProductsHandler(req: Request, res: Response): Promise<void> {
  const query = parseInput(listQuerySchema, req.query, "INVALID_LISTING_QUERY");
  res.json(await listPublicListings(query));
}

export async function getProductHandler(req: Request, res: Response): Promise<void> {
  const slug = parseInput(slugParamSchema, req.params.slug, "INVALID_LISTING_QUERY");
  const product = await getPublicListingBySlug(slug);
  if (!product) {
    throw new AppError("PRODUCT_NOT_FOUND");
  }
  res.json(product);
}

export async function listStoresHandler(req: Request, res: Response): Promise<void> {
  const query = parseInput(storeQuerySchema, req.query, "INVALID_LISTING_QUERY");
  res.json(await listStores(query.q));
}

export async function getStoreHandler(req: Request, res: Response): Promise<void> {
  const slug = parseInput(slugParamSchema, req.params.slug, "INVALID_LISTING_QUERY");
  const store = await getStoreBySlug(slug);
  if (!store) {
    throw new AppError("STORE_NOT_FOUND");
  }
  res.json(store);
}

/** Owner choices for the listing form (stores, farmers, managed desk). */
export async function listingOptionsHandler(_req: Request, res: Response): Promise<void> {
  res.json(await getListingOptions());
}
