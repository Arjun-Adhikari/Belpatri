import type { ListingDto } from "@/lib/catalog";
import { categories } from "@/lib/data";
import type { MarketId } from "@/lib/types";

export type ListingUnit =
  | "kg"
  | "g"
  | "lb"
  | "quintal"
  | "piece"
  | "dozen"
  | "crate"
  | "box"
  | "litre"
  | "packet";

export const LISTING_UNITS: Array<{ value: ListingUnit; label: string }> = [
  { value: "kg", label: "kg" },
  { value: "g", label: "g" },
  { value: "lb", label: "lb" },
  { value: "quintal", label: "Quintal" },
  { value: "litre", label: "Litre" },
  { value: "piece", label: "piece" },
  { value: "dozen", label: "dozen" },
  { value: "crate", label: "crate" },
  { value: "box", label: "box" },
  { value: "packet", label: "packet" },
];

/** The six marketplace categories (everything except the "All" filter pill). */
export const LISTING_CATEGORIES = categories.filter((item) => item.id !== "all");

export const MARKET_LABELS: Record<MarketId, string> = {
  managed: "Managed",
  vendor: "Vendor Store",
  farmer: "Farmer Direct",
};

export const MANAGED_DESK_NAME = "Belpatri Managed Sourcing Desk";

export type ListingItemValues = {
  name: string;
  description: string;
  category: string;
  unit: ListingUnit;
  price: string;
  quantityAvailable: string;
  minOrderQuantity: string;
  harvestBatch: string;
  moisture: string;
  shelfLife: string;
  origin: string;
};

export const emptyListingItem = (): ListingItemValues => ({
  name: "",
  description: "",
  category: LISTING_CATEGORIES[0]?.id ?? "grains",
  unit: "kg",
  price: "",
  quantityAvailable: "",
  minOrderQuantity: "1",
  harvestBatch: "",
  moisture: "",
  shelfLife: "",
  origin: "",
});

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const QUANTITY_PATTERN = /^\d+(\.\d{1,3})?$/;
const UNIT_VALUES = new Set(LISTING_UNITS.map((item) => item.value));

/** Client-side mirror of the API validation, returning the first problem found. */
export function validateListingItem(values: ListingItemValues): string | null {
  const name = values.name.trim();
  if (name.length < 2) return "Product title must be at least 2 characters.";
  if (name.length > 160) return "Product title must be at most 160 characters.";
  if (!values.category) return "Select a category.";
  if (!UNIT_VALUES.has(values.unit)) return "Select a valid unit.";
  if (!MONEY_PATTERN.test(values.price.trim())) {
    return "Price must be a number with up to 2 decimals (e.g. 120 or 120.50).";
  }
  if (!QUANTITY_PATTERN.test(values.quantityAvailable.trim() || "0")) {
    return "Available quantity must be a non-negative number.";
  }
  const moq = values.minOrderQuantity.trim() || "0";
  if (!QUANTITY_PATTERN.test(moq) || Number(moq) <= 0) {
    return "Minimum order quantity must be greater than zero.";
  }
  if (values.description.trim().length > 4000) {
    return "Description must be at most 4000 characters.";
  }
  return null;
}

export type ListingApiItem = {
  name: string;
  description: string | null;
  category: string;
  unit: ListingUnit;
  price: string;
  quantityAvailable: string;
  minOrderQuantity: string;
  harvestBatch: string | null;
  moisture: string | null;
  shelfLife: string | null;
  origin: string | null;
};

const blankToNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/** Converts form values into the exact JSON body the API expects. */
export function toApiItem(values: ListingItemValues): ListingApiItem {
  return {
    name: values.name.trim(),
    description: blankToNull(values.description),
    category: values.category,
    unit: values.unit,
    price: values.price.trim(),
    quantityAvailable: values.quantityAvailable.trim() || "0",
    minOrderQuantity: values.minOrderQuantity.trim(),
    harvestBatch: blankToNull(values.harvestBatch),
    moisture: blankToNull(values.moisture),
    shelfLife: blankToNull(values.shelfLife),
    origin: blankToNull(values.origin),
  };
}

export function dtoToValues(dto: ListingDto): ListingItemValues {
  const unit = UNIT_VALUES.has(dto.unit as ListingUnit)
    ? (dto.unit as ListingUnit)
    : "kg";
  const category =
    LISTING_CATEGORIES.find((item) => item.id === dto.category)?.id ??
    LISTING_CATEGORIES[0]?.id ??
    "grains";
  return {
    name: dto.name,
    description: dto.description ?? "",
    category,
    unit,
    price: dto.price,
    quantityAvailable: dto.quantityAvailable,
    minOrderQuantity: dto.minOrderQuantity,
    harvestBatch: dto.harvestBatch ?? "",
    moisture: dto.moisture ?? "",
    shelfLife: dto.shelfLife ?? "",
    origin: dto.origin ?? "",
  };
}
