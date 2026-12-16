"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { CartLine, MarketId, Product } from "@/lib/types";

export const MARKET_IDS: MarketId[] = ["managed", "vendor", "farmer"];

export const emptyCarts = (): Record<MarketId, CartLine[]> => ({
  managed: [],
  vendor: [],
  farmer: [],
});

/** Every cart may only hold lots from one seller. Managed lots share one desk. */
export const sellerKeyOf = (product: Product) =>
  product.vendorId ?? product.farmerId ?? "belpatri-managed";

export const sellerLabelOf = (product: Product) =>
  product.vendorName ?? product.farmerName ?? "Belpatri Managed Sourcing Desk";

export type CartFailure =
  | "missing"
  | "stock"
  | "moq"
  | "vendor-lock";

export type CartResult =
  | { ok: true; qty: number }
  | { ok: false; reason: CartFailure; min?: number; seller?: string };

interface CartStore {
  carts: Record<MarketId, CartLine[]>;
  hydrated: boolean;
  add: (product: Product, qty?: number) => CartResult;
  setQty: (market: MarketId, productId: string, qty: number) => CartResult;
  remove: (market: MarketId, productId: string) => void;
  clear: (market: MarketId) => void;
  replaceWith: (product: Product, qty?: number) => CartResult;
  setHydrated: () => void;
}

const normaliseQty = (qty: number, min: number) =>
  Math.max(min, Math.round(Number.isFinite(qty) ? qty : min));

const setLines = (
  carts: Record<MarketId, CartLine[]>,
  market: MarketId,
  lines: CartLine[],
): Record<MarketId, CartLine[]> => ({ ...carts, [market]: lines });

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      carts: emptyCarts(),
      hydrated: false,

      add: (product, qty) => {
        if (!product.stock) return { ok: false, reason: "stock" };

        const market = product.market;
        const lines = get().carts[market];
        const seller = sellerKeyOf(product);
        const min = Math.max(1, product.moq);
        const incoming = normaliseQty(qty ?? min, min);

        const conflict = lines.find(
          (line) =>
            line.product.id !== product.id && sellerKeyOf(line.product) !== seller,
        );
        if (conflict) {
          return { ok: false, reason: "vendor-lock", seller: sellerLabelOf(product) };
        }

        const existing = lines.find((line) => line.product.id === product.id);
        const nextQty = existing ? existing.qty + incoming : incoming;
        const nextLines = existing
          ? lines.map((line) =>
              line.product.id === product.id
                ? { ...line, product, qty: nextQty }
                : line,
            )
          : [...lines, { product, qty: nextQty }];

        set({ carts: setLines(get().carts, market, nextLines) });
        return { ok: true, qty: nextQty };
      },

      setQty: (market, productId, qty) => {
        const line = get().carts[market].find(
          (item) => item.product.id === productId,
        );
        if (!line) return { ok: false, reason: "missing" };
        if (!line.product.stock) return { ok: false, reason: "stock" };
        const min = Math.max(1, line.product.moq);
        if (qty < min) return { ok: false, reason: "moq", min };

        const nextQty = Math.round(qty);
        const lines = get().carts[market].map((item) =>
          item.product.id === productId ? { ...item, qty: nextQty } : item,
        );
        set({ carts: setLines(get().carts, market, lines) });
        return { ok: true, qty: nextQty };
      },

      remove: (market, productId) => {
        const lines = get().carts[market].filter(
          (line) => line.product.id !== productId,
        );
        set({ carts: setLines(get().carts, market, lines) });
      },

      clear: (market) => {
        set({ carts: setLines(get().carts, market, []) });
      },

      replaceWith: (product, qty) => {
        if (!product.stock) return { ok: false, reason: "stock" };
        set({ carts: setLines(get().carts, product.market, []) });
        return get().add(product, qty);
      },

      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: "belpatri-cart-v1",
      version: 2,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ carts: state.carts }),
      // Version 1 stored product ids against the static mock catalogue. Those
      // snapshots cannot resolve DB listings, so old carts start empty.
      migrate: () => ({ carts: emptyCarts() }),
      // The header renders on the server too. Hydrate manually after mount so
      // server HTML and the first client render agree.
      skipHydration: true,
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
    },
  ),
);

export const useCartLines = (market: MarketId) =>
  useCartStore((state) => state.carts[market]);

export const useCartHydrated = () => useCartStore((state) => state.hydrated);

export const useCartCount = (market?: MarketId) =>
  useCartStore((state) =>
    market
      ? state.carts[market].length
      : MARKET_IDS.reduce((total, id) => total + state.carts[id].length, 0),
  );
