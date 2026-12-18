import type { Request } from "express";
import type { UserRole } from "../db/schema/users.ts";
import { AppError } from "../errors.ts";

export type ListingActor = {
  id: string;
  role: UserRole;
};

/**
 * THE AUTHORIZATION CHOKEPOINT for listing writes.
 *
 * Current policy (explicitly temporary): any valid signed-in user may create,
 * edit and archive listings and pick the store/farmer they belong to, as long
 * as the request carries a valid session.
 *
 * When verified-owner rules are enabled, only this module changes:
 *   - create: the actor must own the verified business/farmer profile for the
 *     chosen market (managed stays operator/admin-only);
 *   - update/archive: the actor must own the listing row or be an admin.
 */
// TODO(phase-2): enforce ownership/role rules here (see
// docs/future/listing-ownership-permissions.md) — create/update/archive and
// POST /products/batch-delete all route through this module.
export function requireListingActor(req: Request): ListingActor {
  const user = req.currentUser;
  if (!user) {
    throw new AppError("UNAUTHENTICATED");
  }
  return { id: user.id, role: user.role };
}

export function assertCanCreateListing(_actor: ListingActor): void {
  // Open to every authenticated user until verified-owner rules land.
}

export function assertCanMutateListing(
  _actor: ListingActor,
  _listing: { createdBy: string | null },
): void {
  // Open to every authenticated user until ownership rules land.
}
