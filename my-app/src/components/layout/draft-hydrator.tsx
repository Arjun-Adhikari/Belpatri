"use client";

import { useEffect } from "react";

import { useListingDraftStore } from "@/lib/listing-draft-store";

/** Rehydrates the persisted listing draft queue after mount. */
export function DraftHydrator() {
  useEffect(() => {
    const markHydrated = () => useListingDraftStore.getState().setHydrated();
    void Promise.resolve(useListingDraftStore.persist.rehydrate()).then(
      markHydrated,
      markHydrated,
    );
  }, []);

  return null;
}
