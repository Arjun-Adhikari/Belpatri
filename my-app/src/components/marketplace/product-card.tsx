import Link from "next/link";
import { BadgeCheck, Check, Pencil, Star } from "lucide-react";

import { AddLotButton } from "@/components/marketplace/lot-stepper";
import { ProductImage } from "@/components/marketplace/product-image";
import { npr } from "@/lib/format";
import { marketIcons } from "@/lib/icons";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ProductCard({
  product,
  priority = false,
  dense = false,
  selectable = false,
  selected = false,
  onToggle,
  editable = false,
  onEdit,
  liftDelayMs = 0,
}: {
  product: Product;
  priority?: boolean;
  /** Tighter card used by the two-up mobile grid. Desktop is unchanged. */
  dense?: boolean;
  /** Selection mode: the whole card toggles a checkbox instead of navigating. */
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  /** Edit mode: only the pencil button is interactive on the card. */
  editable?: boolean;
  onEdit?: () => void;
  /** Stagger delay in ms applied while selecting, capped so long grids stay snappy. */
  liftDelayMs?: number;
}) {
  const MarketIcon = marketIcons[product.market];

  return (
    <article
      style={
        selectable
          ? { transitionDelay: `${Math.min(Math.max(liftDelayMs, 0), 200)}ms` }
          : undefined
      }
      className={cn(
        "group relative flex flex-col justify-between rounded-2xl border bg-white transition-all ease-out",
        dense ? "p-3 sm:p-4" : "p-4",
        selectable
          ? "z-10 cursor-pointer border-slate-200 shadow-lg duration-300 motion-safe:-translate-y-1 motion-safe:scale-[1.015] hover:z-20 hover:border-green-300 hover:shadow-xl"
          : editable
            ? "z-10 border-slate-200 shadow-lg duration-200 hover:z-20 hover:border-green-300 hover:shadow-xl"
            : "border-slate-200 shadow-xs duration-200 hover:shadow-md",
        selected &&
          "z-10 border-green-600 shadow-xl ring-2 ring-green-600 motion-safe:scale-[1.02]",
      )}
    >
      {selectable ? (
        <>
          <button
            type="button"
            aria-pressed={selected}
            aria-label={`${selected ? "Deselect" : "Select"} ${product.title}`}
            onClick={onToggle}
            className="absolute inset-0 z-20 cursor-pointer rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
          />
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-2.5 right-2.5 z-30 flex size-6 items-center justify-center rounded-full border-2 shadow-sm transition-all duration-200",
              selected
                ? "scale-105 border-green-700 bg-green-700 text-white"
                : "border-slate-300 bg-white/95 text-transparent group-hover:border-green-500",
            )}
          >
            <Check className="size-3.5" strokeWidth={3} />
          </span>
        </>
      ) : null}

      {editable && !selectable ? (
        <button
          type="button"
          aria-label={`Edit ${product.title}`}
          onClick={(event) => {
            event.stopPropagation();
            onEdit?.();
          }}
          className="absolute top-2.5 right-2.5 z-30 flex size-8 cursor-pointer items-center justify-center rounded-full border border-green-200 bg-white text-green-700 shadow-md transition hover:border-green-700 hover:bg-green-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2 active:scale-95"
        >
          <Pencil className="size-4" />
        </button>
      ) : null}

      <div
        inert={selectable || editable ? true : undefined}
        className={cn(
          "flex flex-1 flex-col justify-between",
          (selectable || editable) && "pointer-events-none select-none",
        )}
      >
        <div className={dense ? "space-y-2 sm:space-y-3" : "space-y-3"}>
          <div className="relative">
            <ProductImage
              src={product.image}
              alt={product.imageAlt}
              category={product.category}
              priority={priority}
              className={cn(
                "w-full rounded-xl",
                dense ? "h-28 sm:h-48" : "h-44 sm:h-48",
              )}
            />
            <span
              className={cn(
                "absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50/95 px-2.5 py-1 text-[11px] font-semibold text-green-700 shadow-2xs backdrop-blur-xs",
                dense && "hidden sm:inline-flex",
              )}
            >
              <BadgeCheck className="size-3.5" />
              {product.badge}
            </span>
          </div>

          <div className={dense ? "space-y-0.5 sm:space-y-1" : "space-y-1"}>
            <span className="block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {product.categoryName}
            </span>
            <h3
              className={cn(
                "font-bold text-slate-900 transition-colors group-hover:text-green-800",
                dense
                  ? "line-clamp-2 text-sm sm:line-clamp-1 sm:text-base"
                  : "line-clamp-1 text-base",
              )}
            >
              <Link href={`/products/${product.slug}`}>{product.title}</Link>
            </h3>

            {product.market === "managed" ? (
              <div className="flex items-center gap-1.5 pt-0.5 text-[13px] font-medium text-green-700">
                <BadgeCheck className="size-[15px]" />
                Belpatri Certified
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[13px]">
                <span
                  className={cn(
                    "flex items-center gap-1 font-medium text-slate-600",
                    dense && "min-w-0",
                  )}
                >
                  <MarketIcon className="size-[15px] shrink-0 text-green-700" />
                  <span className="truncate">
                    {product.market === "vendor"
                      ? product.vendorName
                      : product.farmerName}
                  </span>
                </span>
                {product.rating ? (
                  <span
                    className={cn(
                      "flex items-center gap-0.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700",
                      dense && "hidden sm:flex",
                    )}
                  >
                    <Star className="size-3 fill-amber-500 text-amber-500" />
                    {product.rating.toFixed(1)}
                    <span className="font-medium text-amber-700/70">({product.reviews})</span>
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>

        <div
          className={cn(
            "mt-3 flex gap-3 border-t border-slate-100 pt-4",
            dense
              ? "flex-col items-stretch gap-2 pt-3 sm:flex-row sm:items-center sm:justify-between"
              : "items-center justify-between",
          )}
        >
          <div>
            <div className="flex items-baseline gap-1">
              <span
                className={cn(
                  "font-extrabold text-green-800 tabular-nums",
                  dense ? "text-base sm:text-lg" : "text-lg",
                )}
              >
                {npr(product.price)}
              </span>
              <span className="text-[13px] text-slate-400">/{product.unit}</span>
            </div>
            <span className="inline-block text-[11px] font-medium text-slate-500">
              Min: {product.moq} {product.unit}
            </span>
          </div>

          <div className={dense ? "flex items-center sm:gap-2" : "flex items-center gap-2"}>
            <AddLotButton product={product} compact={dense} />
          </div>
        </div>
      </div>
    </article>
  );
}
