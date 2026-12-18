"use client";

import { useListingActions } from "@/components/marketplace/listing-actions";
import { ProductCard } from "@/components/marketplace/product-card";
import {
  EmptyProducts,
  productGridClassName,
} from "@/components/marketplace/product-grid";
import { cn } from "@/lib/utils";

/**
 * Same layout as `ProductGrid`, but cards become selectable for delete or show
 * an edit pencil when the surrounding `ListingActionsProvider` is in a mode.
 */
export function SelectableProductGrid({
  resetHref = "/",
  denseOnMobile = false,
}: {
  resetHref?: string;
  denseOnMobile?: boolean;
}) {
  const { visibleItems, mode, selectedIds, toggle, openEdit } =
    useListingActions();
  const selecting = mode === "delete";
  const editing = mode === "edit";

  if (visibleItems.length === 0) {
    return <EmptyProducts resetHref={resetHref} />;
  }

  return (
    <div className={cn(productGridClassName(denseOnMobile), mode !== "idle" && "relative")}>
      {visibleItems.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          priority={index < 2}
          dense={denseOnMobile}
          selectable={selecting}
          selected={selectedIds.has(product.id)}
          onToggle={() => toggle(product.id)}
          editable={editing}
          onEdit={() => openEdit(product)}
          liftDelayMs={Math.min(index, 10) * 20}
        />
      ))}
    </div>
  );
}
