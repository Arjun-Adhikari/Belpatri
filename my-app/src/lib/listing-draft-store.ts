"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { ListingItemValues } from "@/lib/listing";
import type { MarketId } from "@/lib/types";

export type ListingDraft = ListingItemValues & {
  id: string;
  market: MarketId;
  ownerId: string | null;
  ownerName: string;
  createdAt: number;
};

type NewDraftInput = {
  market: MarketId;
  ownerId?: string | null;
  ownerName: string;
  item: ListingItemValues;
};

interface ListingDraftStore {
  drafts: ListingDraft[];
  hydrated: boolean;
  addDraft: (input: NewDraftInput) => ListingDraft;
  removeDraft: (id: string) => void;
  removeDrafts: (ids: string[]) => void;
  setHydrated: () => void;
}

function newDraftId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const useListingDraftStore = create<ListingDraftStore>()(
  persist(
    (set) => ({
      drafts: [],
      hydrated: false,

      addDraft: ({ market, ownerId, ownerName, item }) => {
        const draft: ListingDraft = {
          ...item,
          id: newDraftId(),
          market,
          ownerId: ownerId ?? null,
          ownerName,
          createdAt: Date.now(),
        };
        set((state) => ({ drafts: [...state.drafts, draft] }));
        return draft;
      },

      removeDraft: (id) => {
        set((state) => ({ drafts: state.drafts.filter((draft) => draft.id !== id) }));
      },

      removeDrafts: (ids) => {
        const remove = new Set(ids);
        set((state) => ({ drafts: state.drafts.filter((draft) => !remove.has(draft.id)) }));
      },

      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: "belpatri-listing-drafts-v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ drafts: state.drafts }),
      // Rendered inside server HTML too; hydrate after mount so both agree.
      skipHydration: true,
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
    },
  ),
);
