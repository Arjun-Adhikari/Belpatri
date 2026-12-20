# Future: listing ownership permissions

Status: Deferred — not part of the select-to-delete feature
Noted: 2026-12-17

## Target rules (to implement later)

| Market        | Who may add / edit / delete               |
| ------------- | ----------------------------------------- |
| Managed       | Belpatri admin / operator role only       |
| Vendor Store  | The vendor that owns the business profile |
| Farmer Direct | The farmer that owns the farmer profile   |

## Current state (temporary)

- `backend/src/services/listing-policy.ts` is deliberately open: any signed-in
  user may create, edit, archive, or delete any listing.
- The batch hard-delete endpoint already routes every id through
  `assertCanMutateListing(actor, listing)`, so tightening that module tightens
  the API automatically.

## Planned work

### Backend

- Implement owner checks in `listing-policy.ts`:
  - managed: actor has an admin/operator role
  - vendor: actor owns the listing's `businessId` profile
  - farmer: actor owns the listing's `farmerId` profile
- Apply the same check to create, update, archive, and batch delete.
- Add a way for the UI to know what the user may mutate. Two options:
  - return a `canDelete` flag from optional auth on catalogue reads, or
  - add an authenticated `POST /api/v1/listings/capabilities` that returns the
    ids the caller may mutate for the current page.

### Frontend

- Pass `deletableIds?: Set<string>` into `ListingActionsProvider`; default = all.
- Non-deletable cards render without a checkbox and cannot be selected.
- Hide the Select-to-delete bar when nothing is selectable.
- Hide/gate Upload, Select-to-edit, and Edit actions per market ownership.
- Surface 403 responses with a clear toast.

## Seams already in place

- `assertCanMutateListing` chokepoint (`backend/src/services/listing-policy.ts`)
- `ListingActionsProvider` accepts an optional `deletableIds` set
- Batch delete handler checks policy per id before deleting
- `TODO(phase-2)` comment at each seam

## Files likely to change

- `backend/src/services/listing-policy.ts`
- `backend/src/routes/products.ts`
- `backend/src/services/products.ts` (ownership columns if needed)
- `src/components/marketplace/listing-actions.tsx`
- `src/components/marketplace/listing-edit-dialog.tsx`
- `src/components/marketplace/listing-upload.tsx`
- `src/components/marketplace/product-card.tsx`
