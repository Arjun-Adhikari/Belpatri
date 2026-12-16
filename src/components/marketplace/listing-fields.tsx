"use client";

import { ImagePlus, Info } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  LISTING_CATEGORIES,
  LISTING_UNITS,
  type ListingItemValues,
  MANAGED_DESK_NAME,
  MARKET_LABELS,
} from "@/lib/listing";
import type { MarketId } from "@/lib/types";
import { cn } from "@/lib/utils";

export type OwnerOption = {
  id: string;
  name: string;
  detail?: string | null;
};

export type OwnerControl =
  | { kind: "managed" }
  | { kind: "fixed"; name: string }
  | {
      kind: "select";
      label: string;
      options: OwnerOption[];
      value: string;
      onValueChange: (id: string) => void;
      loading?: boolean;
      error?: string | null;
    };

const selectClass =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-2xs transition outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10 disabled:cursor-not-allowed disabled:opacity-60";

export function ListingFields({
  values,
  onChange,
  market,
  ownerControl,
  disabled = false,
}: {
  values: ListingItemValues;
  onChange: (patch: Partial<ListingItemValues>) => void;
  market: MarketId;
  ownerControl: OwnerControl;
  disabled?: boolean;
}) {
  const selectOwners = ownerControl.kind === "select" ? ownerControl : null;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="listing-name">Product title</Label>
        <Input
          id="listing-name"
          value={values.name}
          onChange={(event) => onChange({ name: event.target.value })}
          placeholder="e.g. Organic Kavre Red Onions"
          maxLength={160}
          disabled={disabled}
          required
        />
      </div>

      {selectOwners ? (
        <div className="space-y-1.5">
          <Label htmlFor="listing-owner">{selectOwners.label}</Label>
          <select
            id="listing-owner"
            value={selectOwners.value}
            onChange={(event) => selectOwners.onValueChange(event.target.value)}
            disabled={disabled || selectOwners.loading}
            className={selectClass}
          >
            <option value="">
              {selectOwners.loading
                ? "Loading options…"
                : `Select ${selectOwners.label.toLowerCase()}`}
            </option>
            {selectOwners.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
                {option.detail ? ` · ${option.detail}` : ""}
              </option>
            ))}
          </select>
          {selectOwners.error ? (
            <p className="text-xs font-medium text-red-600">{selectOwners.error}</p>
          ) : null}
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <Info className="mt-0.5 size-3.5 shrink-0 text-green-700" />
          <span>
            {ownerControl.kind === "managed"
              ? `Listed under ${MANAGED_DESK_NAME} (${MARKET_LABELS[market]}).`
              : ownerControl.kind === "fixed"
                ? `Owner: ${ownerControl.name}`
                : ""}
          </span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="listing-category">Category</Label>
          <select
            id="listing-category"
            value={values.category}
            onChange={(event) => onChange({ category: event.target.value })}
            disabled={disabled}
            className={selectClass}
          >
            {LISTING_CATEGORIES.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-unit">Unit</Label>
          <select
            id="listing-unit"
            value={values.unit}
            onChange={(event) =>
              onChange({ unit: event.target.value as ListingItemValues["unit"] })
            }
            disabled={disabled}
            className={selectClass}
          >
            {LISTING_UNITS.map((unit) => (
              <option key={unit.value} value={unit.value}>
                {unit.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="listing-price">Price (NPR / unit)</Label>
          <Input
            id="listing-price"
            inputMode="decimal"
            value={values.price}
            onChange={(event) => onChange({ price: event.target.value })}
            placeholder="120.00"
            disabled={disabled}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-moq">Min order qty</Label>
          <Input
            id="listing-moq"
            inputMode="decimal"
            value={values.minOrderQuantity}
            onChange={(event) => onChange({ minOrderQuantity: event.target.value })}
            placeholder="10"
            disabled={disabled}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-qty">Available qty</Label>
          <Input
            id="listing-qty"
            inputMode="decimal"
            value={values.quantityAvailable}
            onChange={(event) => onChange({ quantityAvailable: event.target.value })}
            placeholder="100"
            disabled={disabled}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="listing-description">Description</Label>
        <Textarea
          id="listing-description"
          value={values.description}
          onChange={(event) => onChange({ description: event.target.value })}
          placeholder="Quality grade, processing details and dispatch notes."
          rows={3}
          maxLength={4000}
          disabled={disabled}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="listing-harvest">Harvest batch</Label>
          <Input
            id="listing-harvest"
            value={values.harvestBatch}
            onChange={(event) => onChange({ harvestBatch: event.target.value })}
            placeholder="Nov 2024"
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-moisture">Moisture content</Label>
          <Input
            id="listing-moisture"
            value={values.moisture}
            onChange={(event) => onChange({ moisture: event.target.value })}
            placeholder="10.4%"
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-shelf">Shelf life</Label>
          <Input
            id="listing-shelf"
            value={values.shelfLife}
            onChange={(event) => onChange({ shelfLife: event.target.value })}
            placeholder="12 Months"
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-origin">Origin</Label>
          <Input
            id="listing-origin"
            value={values.origin}
            onChange={(event) => onChange({ origin: event.target.value })}
            placeholder="Kavre, Nepal"
            disabled={disabled}
          />
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-medium text-slate-800">
          Product image
        </span>
        <div
          className={cn(
            "flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3",
            disabled && "opacity-60",
          )}
          aria-disabled="true"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-green-700 shadow-2xs">
            <ImagePlus className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-slate-700">
              Image upload coming soon
            </p>
            <p className="text-xs text-slate-500">
              Listings publish without a photo for now and use the category
              illustration instead.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
