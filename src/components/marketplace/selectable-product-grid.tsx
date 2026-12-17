"use client";

import { useBulkDelete } from "@/components/marketplace/bulk-delete";
import { ProductCard } from "@/components/marketplace/product-card";
import {
  EmptyProducts,
  productGridClassName,
} from "@/components/marketplace/product-grid";
import { cn } from "@/lib/utils";

/**
 * Same layout as `ProductGrid`, but cards become selectable when the
 * surrounding `BulkDeleteProvider` is in selection mode.
 */
export function SelectableProductGrid({
  resetHref = "/",
  denseOnMobile = false,
}: {
  resetHref?: string;
  denseOnMobile?: boolean;
}) {
  const { visibleItems, mode, selectedIds, toggle } = useBulkDelete();

  if (visibleItems.length === 0) {
    return <EmptyProducts resetHref={resetHref} />;
  }

  return (
    <div className={cn(productGridClassName(denseOnMobile), mode && "relative")}>
      {visibleItems.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          priority={index < 2}
          dense={denseOnMobile}
          selectable={mode}
          selected={selectedIds.has(product.id)}
          onToggle={() => toggle(product.id)}
          liftDelayMs={Math.min(index, 10) * 20}
        />
      ))}
    </div>
  );
}
