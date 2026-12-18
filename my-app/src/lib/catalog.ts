import "server-only";

import { categories } from "@/lib/data";
import type { MarketId, Product, Vendor } from "@/lib/types";

/**
 * Server-side catalogue data access. Pages call these helpers and adapt the
 * API's listing rows into the UI `Product` shape. Everything here is fetched
 * from the public catalogue endpoints, so no Clerk session is involved.
 */
const API_BASE_URL =
  process.env.API_BASE_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:8080";

export type ListingStatus = "draft" | "active" | "out_of_stock" | "archived";

export type ListingDto = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: string | null;
  market: MarketId;
  unit: string;
  price: string;
  currency: string;
  quantityAvailable: string;
  minOrderQuantity: string;
  shelfLife: string | null;
  origin: string | null;
  imageUrl: string | null;
  status: ListingStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  vendor: { id: string; name: string; slug: string; location: string | null } | null;
  farmer: { id: string; name: string; location: string | null } | null;
};

export type StoreDto = {
  id: string;
  name: string;
  slug: string;
  type: string;
  description: string | null;
  region: string | null;
  address: string | null;
  licenseNo: string | null;
  leadTime: string | null;
  minOrder: string | null;
};

export type StoreWithProductsDto = StoreDto & { products: ListingDto[] };

export type StoreCatalogue = {
  vendor: Vendor;
  products: Product[];
};

const UNIT_LABELS: Record<string, string> = {
  kg: "kg",
  g: "g",
  lb: "lb",
  quintal: "Quintal",
  piece: "piece",
  dozen: "dozen",
  crate: "crate",
  box: "box",
  litre: "Litre",
  packet: "packet",
};

const MARKET_BADGES: Record<MarketId, string> = {
  managed: "Belpatri Certified",
  vendor: "Verified Vendor",
  farmer: "Farm-gate Direct",
};

const AVATAR_BACKGROUNDS = [
  "bg-emerald-900",
  "bg-amber-900",
  "bg-teal-900",
  "bg-blue-900",
  "bg-green-900",
  "bg-indigo-900",
];

export function unitLabel(unit: string): string {
  return UNIT_LABELS[unit] ?? unit;
}

export function categoryLabel(category: string): string {
  const match = categories.find((item) => item.id === category);
  if (match) return match.label;
  if (!category) return "Other";
  return category.charAt(0).toUpperCase() + category.slice(1);
}

function initialsOf(name: string): string {
  const parts = name
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "VS";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function avatarBgFor(slug: string): string {
  let hash = 0;
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return AVATAR_BACKGROUNDS[hash % AVATAR_BACKGROUNDS.length] ?? "bg-emerald-900";
}

export function adaptProduct(dto: ListingDto): Product {
  const category = dto.category ?? "other";
  const quantity = Number(dto.quantityAvailable);
  const stock = dto.status === "active" && (!Number.isFinite(quantity) || quantity > 0);
  const location = dto.vendor?.location ?? dto.farmer?.location ?? dto.origin ?? undefined;

  return {
    id: dto.id,
    slug: dto.slug,
    market: dto.market,
    category,
    categoryName: categoryLabel(category),
    title: dto.name,
    description: dto.description ?? "",
    price: Number(dto.price),
    unit: unitLabel(dto.unit),
    moq: Number(dto.minOrderQuantity),
    badge: MARKET_BADGES[dto.market],
    stock,
    ...(dto.imageUrl ? { image: dto.imageUrl } : {}),
    imageAlt: `${dto.name}${dto.origin ? ` from ${dto.origin}` : ""}`,
    shelf: dto.shelfLife ?? "—",
    origin: dto.origin ?? location ?? "Nepal",
    unitCode: dto.unit,
    quantityAvailable: Number.isFinite(quantity) ? quantity : 0,
    shelfLifeRaw: dto.shelfLife,
    originRaw: dto.origin,
    ...(location ? { location } : {}),
    ...(dto.vendor
      ? {
          vendorId: dto.vendor.id,
          vendorSlug: dto.vendor.slug,
          vendorName: dto.vendor.name,
        }
      : {}),
    ...(dto.farmer
      ? {
          farmerId: dto.farmer.id,
          farmerName: dto.farmer.name,
          ...(dto.farmer.location ? { village: dto.farmer.location } : {}),
        }
      : {}),
  };
}

export function adaptStore(store: StoreDto, products: Product[]): Vendor {
  const specializationSource = products.length > 0 ? products : [];
  const categoriesSeen: string[] = [];
  for (const product of specializationSource) {
    if (!categoriesSeen.includes(product.categoryName)) {
      categoriesSeen.push(product.categoryName);
    }
    if (categoriesSeen.length === 3) break;
  }

  return {
    id: store.id,
    slug: store.slug,
    name: store.name,
    initials: initialsOf(store.name),
    badge: store.licenseNo ?? "Verified Store",
    specializations:
      categoriesSeen.length > 0 ? categoriesSeen : [store.type.replace(/^\w/, (c) => c.toUpperCase())],
    location: store.address ?? store.region ?? "Nepal",
    leadTime: store.leadTime ?? "Verified Dispatch",
    minOrder: store.minOrder ?? "On request",
    avatarBg: avatarBgFor(store.slug),
    description:
      store.description ??
      `${store.name} is a verified store on the Belpatri marketplace.`,
  };
}

async function apiGet(path: string): Promise<Response> {
  return fetch(`${API_BASE_URL}${path}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
}

export type ProductQuery = {
  market?: MarketId;
  category?: string;
  q?: string;
  sellerId?: string;
  limit?: number;
  offset?: number;
};

export async function getProducts(
  query: ProductQuery = {},
): Promise<{ items: Product[]; total: number }> {
  const params = new URLSearchParams();
  if (query.market) params.set("market", query.market);
  if (query.category) params.set("category", query.category);
  if (query.q) params.set("q", query.q);
  if (query.sellerId) params.set("sellerId", query.sellerId);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.offset !== undefined) params.set("offset", String(query.offset));

  const suffix = params.toString();
  const response = await apiGet(`/api/v1/products${suffix ? `?${suffix}` : ""}`);
  if (!response.ok) {
    throw new Error(`Catalogue request failed (${response.status})`);
  }
  const body = (await response.json()) as {
    items: ListingDto[];
    total: number;
  };
  return { items: body.items.map(adaptProduct), total: body.total };
}

/** Returns `null` for an unknown or archived slug. */
export async function getProductBySlug(slug: string): Promise<Product | null> {
  const response = await apiGet(`/api/v1/products/${encodeURIComponent(slug)}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Catalogue request failed (${response.status})`);
  }
  const dto = (await response.json()) as ListingDto;
  return adaptProduct(dto);
}

export async function getStoreCatalogues(q?: string): Promise<StoreCatalogue[]> {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  const suffix = params.toString();
  const response = await apiGet(`/api/v1/stores${suffix ? `?${suffix}` : ""}`);
  if (!response.ok) {
    throw new Error(`Store request failed (${response.status})`);
  }
  const body = (await response.json()) as { items: StoreWithProductsDto[] };
  return body.items.map((store) => {
    const products = store.products.map(adaptProduct);
    return { vendor: adaptStore(store, products), products };
  });
}

/** Returns `null` for an unknown store slug. */
export async function getStoreCatalogue(slug: string): Promise<StoreCatalogue | null> {
  const response = await apiGet(`/api/v1/stores/${encodeURIComponent(slug)}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Store request failed (${response.status})`);
  }
  const body = (await response.json()) as {
    store: StoreDto;
    products: ListingDto[];
  };
  const products = body.products.map(adaptProduct);
  return { vendor: adaptStore(body.store, products), products };
}
