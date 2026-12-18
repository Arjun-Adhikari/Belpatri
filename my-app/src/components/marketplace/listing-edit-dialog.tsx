"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";

import { ListingFields } from "@/components/marketplace/listing-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type ListingItemValues,
  MANAGED_DESK_NAME,
  productToValues,
  validateListingItem,
} from "@/lib/listing";
import type { Product } from "@/lib/types";

function ownerNameOf(product: Product): string {
  if (product.market === "managed") return MANAGED_DESK_NAME;
  if (product.market === "vendor") return product.vendorName ?? "Vendor store";
  return product.farmerName ?? "Farmer";
}

/**
 * Single edit surface shared by every catalogue grid. The provider guarantees
 * only one target is open at a time, so this dialog owns its local draft values.
 */
export function ListingEditDialog({
  product,
  saving,
  error,
  onClose,
  onSave,
}: {
  product: Product;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (values: ListingItemValues) => void | Promise<void>;
}) {
  const [values, setValues] = useState<ListingItemValues>(() =>
    productToValues(product),
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const message = validationError ?? error;

  const handleSave = () => {
    if (saving) return;
    const validation = validateListingItem(values);
    if (validation) {
      setValidationError(validation);
      return;
    }
    setValidationError(null);
    void onSave(values);
  };

  const ownerName = ownerNameOf(product);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-slate-900">
            Edit listing
          </DialogTitle>
          <DialogDescription>
            Update the details buyers see for “{product.title}”.
          </DialogDescription>
        </DialogHeader>

        <ListingFields
          values={values}
          onChange={(patch) => {
            setValidationError(null);
            setValues((current) => ({ ...current, ...patch }));
          }}
          market={product.market}
          ownerControl={
            product.market === "managed"
              ? { kind: "managed" }
              : { kind: "fixed", name: ownerName }
          }
          disabled={saving}
        />

        {message ? (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
          >
            {message}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="rounded-xl"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
