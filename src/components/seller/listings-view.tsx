"use client";

import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useAuthState } from "@/components/auth/use-auth-state";
import { ListingFields } from "@/components/marketplace/listing-fields";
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
import type { ListingDto, ListingStatus } from "@/lib/catalog";
import { npr } from "@/lib/format";
import {
  dtoToValues,
  LISTING_CATEGORIES,
  LISTING_UNITS,
  type ListingItemValues,
  MANAGED_DESK_NAME,
  MARKET_LABELS,
  toApiItem,
  validateListingItem,
} from "@/lib/listing";
import { cn } from "@/lib/utils";

type Filter = "all" | ListingStatus;

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "draft", label: "Draft" },
  { value: "archived", label: "Archived" },
];

const EDITABLE_STATUSES: Array<{ value: ListingStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "draft", label: "Draft" },
];

const STATUS_STYLES: Record<ListingStatus, string> = {
  active: "border-green-200 bg-green-50 text-green-800",
  out_of_stock: "border-amber-200 bg-amber-50 text-amber-800",
  draft: "border-slate-200 bg-slate-100 text-slate-700",
  archived: "border-red-200 bg-red-50 text-red-700",
};

const STATUS_LABELS: Record<ListingStatus, string> = {
  active: "Active",
  out_of_stock: "Out of stock",
  draft: "Draft",
  archived: "Archived",
};

function categoryLabelOf(category: string | null): string {
  if (!category) return "Other";
  const match = LISTING_CATEGORIES.find((item) => item.id === category);
  return match?.label ?? category;
}

function unitLabelOf(unit: string): string {
  return LISTING_UNITS.find((item) => item.value === unit)?.label ?? unit;
}

function ownerLabelOf(listing: ListingDto): string {
  if (listing.market === "managed") return MANAGED_DESK_NAME;
  return listing.vendor?.name ?? listing.farmer?.name ?? "—";
}

export function ListingsView() {
  const router = useRouter();
  const pathname = usePathname();
  const apiFetch = useApiClient();
  const apiFetchRef = useRef(apiFetch);
  useEffect(() => {
    apiFetchRef.current = apiFetch;
  }, [apiFetch]);

  const { loaded, signedIn } = useAuthState();

  const [listings, setListings] = useState<ListingDto[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const requestRef = useRef(0);

  const redirectToSignIn = useCallback(() => {
    const redirect = `${pathname}${window.location.search}`;
    router.replace(`/sign-in?redirect_url=${encodeURIComponent(redirect)}`);
  }, [pathname, router]);

  const loadListings = useCallback(async () => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setState("loading");
    setErrorMessage(null);

    try {
      const result = await apiFetchRef.current<{ items: ListingDto[] }>(
        "/api/v1/seller/products",
      );
      if (requestRef.current !== requestId) return;
      setListings(result.items);
      setState("ready");
    } catch (error: unknown) {
      if (requestRef.current !== requestId) return;
      if (error instanceof ApiError && error.status === 401) {
        redirectToSignIn();
        return;
      }
      setErrorMessage(
        error instanceof ApiError
          ? `${error.message} (${error.status})`
          : "Could not reach the Belpatri API.",
      );
      setState("error");
    }
  }, [redirectToSignIn]);

  useEffect(() => {
    if (!loaded) return;
    if (!signedIn) {
      redirectToSignIn();
      return;
    }

    void loadListings();
    return () => {
      requestRef.current += 1;
    };
  }, [loaded, signedIn, redirectToSignIn, loadListings]);

  const [editTarget, setEditTarget] = useState<ListingDto | null>(null);
  const [editValues, setEditValues] = useState<ListingItemValues>(() =>
    dtoToValues({
      id: "",
      name: "",
      slug: "",
      description: null,
      category: null,
      market: "managed",
      unit: "kg",
      price: "0",
      currency: "NPR",
      quantityAvailable: "0",
      minOrderQuantity: "1",
      harvestBatch: null,
      moisture: null,
      shelfLife: null,
      origin: null,
      imageUrl: null,
      status: "draft",
      createdBy: null,
      createdAt: "",
      updatedAt: "",
      vendor: null,
      farmer: null,
    }),
  );
  const [editStatus, setEditStatus] = useState<ListingStatus>("active");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<ListingDto | null>(null);
  const [archiving, setArchiving] = useState(false);

  const openEdit = (listing: ListingDto) => {
    setEditTarget(listing);
    setEditValues(dtoToValues(listing));
    setEditStatus(listing.status === "archived" ? "out_of_stock" : listing.status);
    setEditError(null);
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    setEditError(null);

    const validation = validateListingItem(editValues);
    if (validation) {
      setEditError(validation);
      return;
    }

    setSaving(true);
    try {
      const updated = await apiFetchRef.current<ListingDto>(
        `/api/v1/products/${editTarget.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            ...toApiItem(editValues),
            status: editStatus,
          }),
        },
      );
      setListings((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast.success("Listing updated", {
        description: `${updated.name} has been saved.`,
      });
      setEditTarget(null);
      router.refresh();
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        toast.error("Session expired", {
          description: "Sign in again to edit your listings.",
        });
        redirectToSignIn();
      } else {
        setEditError(
          error instanceof ApiError
            ? `${error.message} (${error.status})`
            : "Could not reach the Belpatri API.",
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const archiveListing = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const archived = await apiFetchRef.current<ListingDto>(
        `/api/v1/products/${archiveTarget.id}`,
        { method: "DELETE" },
      );
      setListings((current) =>
        current.map((item) => (item.id === archived.id ? archived : item)),
      );
      toast.success("Listing archived", {
        description: `${archived.name} is no longer visible in the public catalogue.`,
      });
      setArchiveTarget(null);
      router.refresh();
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        toast.error("Session expired", {
          description: "Sign in again to archive your listings.",
        });
        redirectToSignIn();
      } else {
        toast.error("Archive failed", {
          description:
            error instanceof ApiError
              ? `${error.message} (${error.status})`
              : "Could not reach the Belpatri API.",
        });
      }
    } finally {
      setArchiving(false);
    }
  };

  const counts = listings.reduce<Record<Filter, number>>(
    (acc, listing) => {
      acc.all += 1;
      acc[listing.status] += 1;
      return acc;
    },
    { all: 0, active: 0, out_of_stock: 0, draft: 0, archived: 0 },
  );

  const visible =
    filter === "all"
      ? listings
      : listings.filter((listing) => listing.status === filter);

  if (!loaded || (signedIn && state === "loading")) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 pt-6 pb-16 sm:px-6">
        <div className="h-10 w-56 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (!signedIn) {
    return null;
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 pt-5 pb-16 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/"
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-green-800"
          >
            <ArrowLeft className="size-3.5" />
            Back to marketplace
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            My listings
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            Edit prices, stock and lot details, or archive listings you no
            longer sell. Archived listings stay in records but disappear from
            the public catalogue.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="rounded-xl border-slate-200 text-[13px] font-semibold"
            onClick={() => void loadListings()}
            disabled={state === "loading"}
          >
            <RefreshCw
              className={cn("size-4", state === "loading" && "animate-spin")}
            />
            Refresh
          </Button>
          <Button
            className="rounded-xl text-[13px] font-semibold"
            render={<Link href="/?market=managed" />}
          >
            <Plus className="size-4" />
            Add on marketplace
          </Button>
        </div>
      </div>

      {state === "error" ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-10 text-center">
          <AlertTriangle className="mx-auto mb-2 size-8 text-red-500" />
          <h2 className="text-sm font-bold text-red-900">
            Could not load your listings
          </h2>
          <p className="mt-1 text-[13px] text-red-800/80">{errorMessage}</p>
          <Button
            variant="outline"
            className="mt-4 rounded-xl border-red-300 bg-white text-red-800"
            onClick={() => void loadListings()}
          >
            Try again
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setFilter(item.value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  filter === item.value
                    ? "border-green-700 bg-green-700 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-green-300 hover:text-green-800",
                )}
              >
                {item.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                    filter === item.value
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-500",
                  )}
                >
                  {counts[item.value]}
                </span>
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
              <h2 className="text-sm font-bold text-slate-700">
                {listings.length === 0
                  ? "You have not published any listings yet"
                  : "No listings in this view"}
              </h2>
              <p className="mt-1 text-[13px] text-slate-400">
                {listings.length === 0
                  ? "Use the upload listing panel on the Managed, Vendor Store or Farmer Direct market to add products."
                  : "Switch the filter to see your other listings."}
              </p>
              {listings.length === 0 ? (
                <Button
                  className="mt-4 rounded-xl text-[13px] font-semibold"
                  render={<Link href="/" />}
                >
                  Go to marketplace
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="space-y-3">
              {visible.map((listing) => (
                <li
                  key={listing.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold",
                            STATUS_STYLES[listing.status],
                          )}
                        >
                          {STATUS_LABELS[listing.status]}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {MARKET_LABELS[listing.market]}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">
                          {categoryLabelOf(listing.category)}
                        </span>
                      </div>
                      <h2 className="mt-2 truncate text-base font-bold text-slate-900">
                        {listing.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {ownerLabelOf(listing)}
                        {listing.origin ? ` · ${listing.origin}` : ""}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
                        <span>
                          <span className="font-bold text-slate-900">
                            {npr(Number(listing.price))}
                          </span>{" "}
                          / {unitLabelOf(listing.unit)}
                        </span>
                        <span>
                          MOQ:{" "}
                          <span className="font-semibold">
                            {Number(listing.minOrderQuantity)}{" "}
                            {unitLabelOf(listing.unit)}
                          </span>
                        </span>
                        <span>
                          Available:{" "}
                          <span className="font-semibold">
                            {Number(listing.quantityAvailable)}{" "}
                            {unitLabelOf(listing.unit)}
                          </span>
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {listing.status !== "archived" ? (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl border-slate-200 text-xs font-semibold"
                            onClick={() => openEdit(listing)}
                          >
                            <Pencil className="size-3.5" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                            onClick={() => setArchiveTarget(listing)}
                          >
                            <Archive className="size-3.5" />
                            Archive
                          </Button>
                        </>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400">
                          Hidden from catalogue
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open && !saving) setEditTarget(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit listing
            </DialogTitle>
            <DialogDescription>
              Update the lot details buyers see on the marketplace.
            </DialogDescription>
          </DialogHeader>

          {editTarget ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-listing-status"
                  className="block text-sm font-medium text-slate-800"
                >
                  Visibility
                </label>
                <select
                  id="edit-listing-status"
                  value={editStatus}
                  onChange={(event) =>
                    setEditStatus(event.target.value as ListingStatus)
                  }
                  disabled={saving}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-2xs outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-600/10 disabled:opacity-60"
                >
                  {EDITABLE_STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </div>

              <ListingFields
                values={editValues}
                onChange={(patch) =>
                  setEditValues((current) => ({ ...current, ...patch }))
                }
                market={editTarget.market}
                ownerControl={{
                  kind: "fixed",
                  name: ownerLabelOf(editTarget),
                }}
                disabled={saving}
              />

              {editError ? (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {editError}
                </p>
              ) : null}
            </>
          ) : null}

          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-xl"
              onClick={() => setEditTarget(null)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              className="rounded-xl"
              onClick={() => void saveEdit()}
              disabled={saving}
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={archiveTarget !== null}
        onOpenChange={(open) => {
          if (!open && !archiving) setArchiveTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Archive this listing?
            </DialogTitle>
            <DialogDescription>
              {archiveTarget
                ? `“${archiveTarget.name}” will be removed from the public catalogue and storefront. This keeps the record for history instead of deleting it.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-xl"
              onClick={() => setArchiveTarget(null)}
              disabled={archiving}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="rounded-xl"
              onClick={() => void archiveListing()}
              disabled={archiving}
            >
              {archiving ? <Loader2 className="size-4 animate-spin" /> : null}
              Archive listing
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
