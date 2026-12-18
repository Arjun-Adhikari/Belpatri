import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  MapPin,
  Store,
  TriangleAlert,
} from "lucide-react";

import { Container } from "@/components/layout/container";
import {
  ListingActionsBar,
  ListingActionsProvider,
} from "@/components/marketplace/listing-actions";
import { CategoryPills } from "@/components/marketplace/category-pills";
import { ListingUpload } from "@/components/marketplace/listing-upload";
import { MarketHero } from "@/components/marketplace/market-hero";
import { MarketTabs } from "@/components/marketplace/market-tabs";
import { SelectableProductGrid } from "@/components/marketplace/selectable-product-grid";
import { SortSelect } from "@/components/marketplace/sort-select";
import { VendorCard } from "@/components/marketplace/vendor-card";
import {
  getProducts,
  getStoreCatalogues,
  type StoreCatalogue,
} from "@/lib/catalog";
import { getServerAuthState } from "@/lib/server-auth";
import type { MarketId, Product } from "@/lib/types";

const validMarkets: MarketId[] = ["managed", "vendor", "farmer"];

export const instant = false;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { signedIn } = await getServerAuthState();
  const marketParam = typeof params.market === "string" ? params.market : "managed";
  const market: MarketId = validMarkets.includes(marketParam as MarketId)
    ? (marketParam as MarketId)
    : "managed";
  const category = typeof params.category === "string" ? params.category : "all";
  const query = typeof params.q === "string" ? params.q.trim() : "";

  let listings: Product[] = [];
  let vendorCatalogues: StoreCatalogue[] = [];
  let unavailable = false;

  try {
    if (market === "vendor") {
      vendorCatalogues = await getStoreCatalogues(query || undefined);
    } else {
      const result = await getProducts({
        market,
        ...(category !== "all" ? { category } : {}),
        ...(query ? { q: query } : {}),
        limit: 100,
      });
      listings = result.items;
    }
  } catch {
    unavailable = true;
  }

  const resetHref = `/?market=${market}`;

  return (
    <Container className="space-y-6 pb-12 pt-5">
      <MarketTabs active={market} q={query || undefined} category={category} />

      <MarketHero market={market} />

      {unavailable ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-10 text-center">
          <TriangleAlert className="mx-auto mb-2 size-9 text-amber-600" />
          <h3 className="text-sm font-bold text-amber-950">
            Catalogue temporarily unavailable
          </h3>
          <p className="mt-1 text-[13px] text-amber-900/70">
            The marketplace API could not be reached. Please try again shortly.
          </p>
        </div>
      ) : market === "vendor" ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2 px-0.5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {vendorCatalogues.length} verified vendor stores
              </h2>
              <p className="text-[13px] text-slate-500">
                Open a store to browse its categories and listed lots. Every
                vendor keeps its own isolated cart.
              </p>
            </div>
          </div>

          {vendorCatalogues.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center shadow-xs">
              <Store className="mx-auto mb-2 size-10 text-slate-300" />
              <h3 className="text-sm font-bold text-slate-700">
                No vendor stores match “{query}”
              </h3>
              <p className="mt-1 text-[13px] text-slate-400">
                Try another store name, city or specialisation.
              </p>
              <Link
                href="/?market=vendor"
                className="mt-4 inline-flex items-center gap-1 rounded-xl bg-green-700 px-4 py-2 text-[13px] font-bold text-white transition hover:bg-green-800"
              >
                Reset search
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {vendorCatalogues.map(({ vendor, products }) => (
                <div key={vendor.id} className="min-w-0 space-y-2">
                  <VendorCard vendor={vendor} products={products} />
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-xs text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Clock3 className="size-3.5 text-green-700" />
                      {vendor.leadTime}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MapPin className="size-3.5 text-green-700" />
                      Min order {vendor.minOrder}
                    </span>
                    <Link
                      href={`/vendors/${vendor.slug}`}
                      className="font-bold text-green-700 transition hover:text-green-800"
                    >
                      View catalogue
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-950">
            <span className="flex items-center gap-2">
              <Store className="size-4 text-amber-700" />
              Products from different vendors are never mixed in one cart.
            </span>
            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900">
              Single-Vendor Rule
            </span>
          </div>
        </section>
      ) : (
        <ListingActionsProvider items={listings}>
          <ListingUpload market={market} />

          <ListingActionsBar signedIn={signedIn} />

          <CategoryPills market={market} active={category} q={query || undefined} />

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[13px] font-medium text-slate-500">
              <span>
                Showing {listings.length}{" "}
                {market === "farmer" ? "farm-gate lots" : "verified lots"}
                {query ? ` for “${query}”` : ""}
              </span>
              <SortSelect />
            </div>

            <SelectableProductGrid resetHref={resetHref} denseOnMobile />
          </section>
        </ListingActionsProvider>
      )}
    </Container>
  );
}
