import { Router } from "express";
import type { createAuthenticate } from "../middleware/authenticate.ts";
import { accountSummaryHandler } from "./account.ts";
import {
  getProductHandler,
  getStoreHandler,
  listingOptionsHandler,
  listProductsHandler,
  listStoresHandler,
} from "./catalog.ts";
import {
  archiveListingHandler,
  createListingBatchHandler,
  createListingHandler,
  deleteListingsBatchHandler,
  sellerProductsHandler,
  updateListingHandler,
} from "./products.ts";

/**
 * `/api/v1` is split by an explicit auth barrier:
 *
 * - PUB-READ: catalogue reads registered before `router.use(authenticate)`.
 *   Only active listings are ever returned here.
 * - AUTH: everything registered after the barrier requires a valid session.
 *   A new route added below the barrier is authenticated by default.
 */
export function createV1Router(authenticate: ReturnType<typeof createAuthenticate>): Router {
  const router = Router();

  // ---- Public catalogue reads (guest accessible) -------------------------
  router.get("/products", listProductsHandler);
  router.get("/products/:slug", getProductHandler);
  router.get("/stores", listStoresHandler);
  router.get("/stores/:slug", getStoreHandler);

  // ---- Auth barrier ------------------------------------------------------
  router.use(authenticate);

  router.get("/account/summary", accountSummaryHandler);
  router.get("/listing-options", listingOptionsHandler);
  router.get("/seller/products", sellerProductsHandler);
  router.post("/products", createListingHandler);
  router.post("/products/batch", createListingBatchHandler);
  router.post("/products/batch-delete", deleteListingsBatchHandler);
  router.patch("/products/:id", updateListingHandler);
  router.delete("/products/:id", archiveListingHandler);

  return router;
}
