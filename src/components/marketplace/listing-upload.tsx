"use client";

import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useAuthState } from "@/components/auth/use-auth-state";
import {
  type OwnerOption,
  ListingFields,
} from "@/components/marketplace/listing-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, useApiClient } from "@/lib/api-client";
import type { ListingDto } from "@/lib/catalog";
import {
  emptyListingItem,
  LISTING_UNITS,
  type ListingItemValues,
  MANAGED_DESK_NAME,
  MARKET_LABELS,
  toApiItem,
  validateListingItem,
} from "@/lib/listing";
import {
  type ListingDraft,
  useListingDraftStore,
} from "@/lib/listing-draft-store";
import type { MarketId } from "@/lib/types";

type ListingOptionsResponse = {
  managed: { id: string; name: string } | null;
  vendors: Array<{ id: string; name: string; slug: string; address: string | null }>;
  farmers: Array<{ id: string; name: string; region: string | null }>;
};

type OptionsState =
  | { status: "idle"; farmers: OwnerOption[] }
  | { status: "loading"; farmers: OwnerOption[] }
  | { status: "ready"; farmers: OwnerOption[] }
  | { status: "error"; farmers: OwnerOption[]; message: string };

export function ListingUpload({
  market,
  lockedOwner,
}: {
  market: MarketId;
  /** Vendor storefronts pre-select and lock their own store. */
  lockedOwner?: { id: string; name: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const apiFetch = useApiClient();
  const { loaded, signedIn } = useAuthState();
  const apiFetchRef = useRef(apiFetch);
  useEffect(() => {
    apiFetchRef.current = apiFetch;
  }, [apiFetch]);

  const allDrafts = useListingDraftStore((state) => state.drafts);
  const hydrated = useListingDraftStore((state) => state.hydrated);
  const addDraft = useListingDraftStore((state) => state.addDraft);
  const removeDraft = useListingDraftStore((state) => state.removeDraft);
  const removeDrafts = useListingDraftStore((state) => state.removeDrafts);

  const scopedDrafts = hydrated
    ? allDrafts.filter(
        (draft) =>
          draft.market === market &&
          (lockedOwner ? draft.ownerId === lockedOwner.id : true),
      )
    : [];

  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<ListingItemValues>(() => emptyListingItem());
  const [ownerId, setOwnerId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [options, setOptions] = useState<OptionsState>({
    status: "idle",
    farmers: [],
  });

  const needsFarmerOptions = market === "farmer" && !lockedOwner;

  useEffect(() => {
    if (!open || !signedIn || !needsFarmerOptions) return;
    if (options.status !== "idle") return;

    let cancelled = false;
    setOptions({ status: "loading", farmers: [] });
    apiFetchRef
      .current<ListingOptionsResponse>("/api/v1/listing-options")
      .then((result) => {
        if (cancelled) return;
        setOptions({
          status: "ready",
          farmers: result.farmers.map((farmer) => ({
            id: farmer.id,
            name: farmer.name,
            detail: farmer.region,
          })),
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setOptions({
          status: "error",
          farmers: [],
          message:
            error instanceof ApiError
              ? `${error.message} (${error.status})`
              : "Could not load farmers.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [open, signedIn, needsFarmerOptions, options.status]);

  const redirectToSignIn = () => {
    const redirect =
      typeof window === "undefined"
        ? pathname
        : `${window.location.pathname}${window.location.search}`;
    router.push(`/sign-in?redirect_url=${encodeURIComponent(redirect)}`);
  };

  const openDialog = () => {
    if (!loaded) return;
    if (!signedIn) {
      redirectToSignIn();
      return;
    }
    setValues(emptyListingItem());
    setFormError(null);
    setOpen(true);
  };

  const ownerControl = (() => {
    if (market === "managed") {
      return { kind: "managed" as const };
    }
    if (lockedOwner) {
      return { kind: "fixed" as const, name: lockedOwner.name };
    }
    return {
      kind: "select" as const,
      label: "Farmer",
      options: options.farmers,
      value: ownerId,
      onValueChange: setOwnerId,
      loading: options.status === "loading",
      error:
        options.status === "error"
          ? options.message
          : formError && options.status === "ready" && !ownerId
            ? "Select the farmer this listing belongs to."
            : null,
    };
  })();

  const resolveOwner = (): { ownerId: string | null; ownerName: string } | null => {
    if (market === "managed") {
      return { ownerId: null, ownerName: MANAGED_DESK_NAME };
    }
    if (lockedOwner) {
      return { ownerId: lockedOwner.id, ownerName: lockedOwner.name };
    }
    const farmer = options.farmers.find((option) => option.id === ownerId);
    if (!farmer) {
      setFormError("Select the farmer this listing belongs to.");
      return null;
    }
    return { ownerId: farmer.id, ownerName: farmer.name };
  };

  const handleAddDraft = () => {
    setFormError(null);
    const validation = validateListingItem(values);
    if (validation) {
      setFormError(validation);
      return;
    }
    const owner = resolveOwner();
    if (!owner) return;

    const draft = addDraft({
      market,
      ownerId: owner.ownerId,
      ownerName: owner.ownerName,
      item: values,
    });
    toast.success("Added to drafts", {
      description: `${draft.name.trim()} is queued for upload.`,
    });
    setValues(emptyListingItem());
  };

  const uploadDrafts = async (draftsToUpload: ListingDraft[]) => {
    if (draftsToUpload.length === 0) return;

    setUploading(true);
    const groups = new Map<string, ListingDraft[]>();
    for (const draft of draftsToUpload) {
      const key = `${draft.market}:${draft.ownerId ?? ""}`;
      const group = groups.get(key);
      if (group) group.push(draft);
      else groups.set(key, [draft]);
    }

    let uploadedCount = 0;
    const succeededIds: string[] = [];
    try {
      for (const group of groups.values()) {
        const first = group[0];
        if (!first) continue;
        const response = await apiFetchRef.current<{
          items: ListingDto[];
          count: number;
        }>("/api/v1/products/batch", {
          method: "POST",
          body: JSON.stringify({
            market: first.market,
            ...(first.ownerId ? { ownerId: first.ownerId } : {}),
            items: group.map((draft) => toApiItem(draft)),
          }),
        });
        uploadedCount += response.count ?? response.items.length ?? group.length;
        succeededIds.push(...group.map((draft) => draft.id));
      }

      removeDrafts(succeededIds);
      toast.success("Listings uploaded", {
        description: `${uploadedCount} listing${uploadedCount === 1 ? "" : "s"} published to the catalogue.`,
      });
      router.refresh();
      setOpen(false);
    } catch (error: unknown) {
      if (succeededIds.length > 0) {
        removeDrafts(succeededIds);
        router.refresh();
      }
      if (error instanceof ApiError && error.status === 401) {
        toast.error("Session expired", {
          description: "Sign in again to upload your drafts.",
        });
        redirectToSignIn();
      } else {
        const message =
          error instanceof ApiError
            ? `${error.message}${error.code ? ` (${error.code})` : ""}`
            : "Could not reach the Belpatri API.";
        toast.error("Upload failed", {
          description:
            succeededIds.length > 0
              ? `${message} ${succeededIds.length} succeeded earlier; remaining drafts are still queued.`
              : message,
        });
      }
    } finally {
      setUploading(false);
    }
  };

  const draftCountLabel = `${scopedDrafts.length} draft${scopedDrafts.length === 1 ? "" : "s"}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-green-200 bg-green-50/60 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">
            Sell on {MARKET_LABELS[market]}
          </p>
          <p className="text-xs text-slate-500">
            {scopedDrafts.length > 0
              ? `${draftCountLabel} waiting. Add more or upload them together.`
              : "Add lots to drafts, review them, then upload the whole batch."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {scopedDrafts.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-green-300 bg-white text-[13px] font-semibold text-green-800"
              onClick={() => void uploadDrafts(scopedDrafts)}
              disabled={uploading}
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              Upload all ({scopedDrafts.length})
            </Button>
          ) : null}
          <Button
            type="button"
            className="rounded-xl text-[13px] font-semibold"
            onClick={openDialog}
          >
            <Plus className="size-4" />
            Upload listing
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Upload listing
            </DialogTitle>
            <DialogDescription>
              Add one or more lots to your draft queue, then upload them in a
              single batch.
            </DialogDescription>
          </DialogHeader>

          <ListingFields
            values={values}
            onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
            market={market}
            ownerControl={ownerControl}
            disabled={uploading}
          />

          {formError ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {formError}
            </p>
          ) : null}

          {options.status === "error" && needsFarmerOptions ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit rounded-xl"
              onClick={() => {
                setOptions({ status: "idle", farmers: [] });
              }}
            >
              Retry loading farmers
            </Button>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-green-300 text-green-800"
              onClick={handleAddDraft}
              disabled={uploading || (options.status === "loading" && needsFarmerOptions)}
            >
              <Plus className="size-4" />
              Add to drafts
            </Button>
          </div>

          <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[13px] font-bold text-slate-800">
                Draft queue ({scopedDrafts.length})
              </h3>
              {scopedDrafts.length > 0 ? (
                <button
                  type="button"
                  className="text-[11px] font-semibold text-slate-400 transition hover:text-red-600"
                  onClick={() => removeDrafts(scopedDrafts.map((draft) => draft.id))}
                  disabled={uploading}
                >
                  Clear all
                </button>
              ) : null}
            </div>

            {scopedDrafts.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-400">
                No drafts in this queue yet. Fill the form and choose “Add to
                drafts” to build your upload batch.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {scopedDrafts.map((draft) => {
                  const unit =
                    LISTING_UNITS.find((item) => item.value === draft.unit)
                      ?.label ?? draft.unit;
                  return (
                    <li
                      key={draft.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-slate-800">
                          {draft.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {MARKET_LABELS[draft.market]} · {draft.ownerName} · NPR{" "}
                          {draft.price}/{unit} · MOQ {draft.minOrderQuantity}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDraft(draft.id)}
                        disabled={uploading}
                        className="flex size-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        aria-label={`Remove draft ${draft.name}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => setOpen(false)}
              disabled={uploading}
            >
              Close
            </Button>
            <Button
              type="button"
              className="rounded-xl"
              onClick={() => void uploadDrafts(scopedDrafts)}
              disabled={uploading || scopedDrafts.length === 0}
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              Upload all ({scopedDrafts.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
