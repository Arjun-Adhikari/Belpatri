"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ListChecks, Loader2, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { ListingEditDialog } from "@/components/marketplace/listing-edit-dialog";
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
import { useCartStore } from "@/lib/cart-store";
import {
  applyListingValues,
  type ListingItemValues,
  toApiItem,
  validateListingItem,
} from "@/lib/listing";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

type ListingActionMode = "idle" | "delete" | "edit";

interface ListingActionsContextValue {
  mode: ListingActionMode;
  busy: boolean;
  visibleItems: Product[];
  selectedIds: Set<string>;
  allSelected: boolean;
  isSelected: (id: string) => boolean;
  toggle: (id: string) => void;
  enterDelete: () => void;
  enterEdit: () => void;
  exitMode: () => void;
  selectAll: () => void;
  clearSelection: () => void;
  requestDelete: () => void;
  confirmOpen: boolean;
  setConfirmOpen: (open: boolean) => void;
  confirmDelete: () => Promise<void>;
  openEdit: (product: Product) => void;
}

const ListingActionsContext = createContext<ListingActionsContextValue | null>(
  null,
);

/** Mirrors the backend's MAX_BATCH_SIZE; larger selections are sent in chunks. */
const DELETE_CHUNK_SIZE = 50;

export function useListingActions(): ListingActionsContextValue {
  const value = useContext(ListingActionsContext);
  if (!value) {
    throw new Error(
      "useListingActions must be used inside <ListingActionsProvider>",
    );
  }
  return value;
}

function redirectToSignIn(
  router: ReturnType<typeof useRouter>,
  pathname: string,
): void {
  const redirect =
    typeof window === "undefined"
      ? pathname
      : `${window.location.pathname}${window.location.search}`;
  router.push(`/sign-in?redirect_url=${encodeURIComponent(redirect)}`);
}

type EditOverride = {
  /** The server-rendered card this override was derived from. */
  server: Product;
  /** The optimistically updated card shown until fresh server props arrive. */
  latest: Product;
};

/**
 * Shared state for the catalogue action bar and the grid it controls.
 * Delete selection and edit mode are mutually exclusive modes of the same
 * provider, and only one listing edit dialog can be open at a time.
 *
 * `deletableIds` is optional so future ownership rules can restrict which
 * cards are selectable without touching the bar, animation, or dialog.
 * TODO(phase-2): feed `deletableIds` from listing ownership capabilities
 * (see docs/future/listing-ownership-permissions.md).
 * The bar is only rendered when the server confirms a signed-in viewer.
 */
export function ListingActionsProvider({
  items,
  deletableIds,
  children,
}: {
  items: Product[];
  /** When provided, only these ids may be selected/deleted. Defaults to all. */
  deletableIds?: Set<string>;
  children: ReactNode;
}) {
  const apiFetch = useApiClient();
  const router = useRouter();
  const pathname = usePathname();

  const [mode, setMode] = useState<ListingActionMode>("idle");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [updatedItems, setUpdatedItems] = useState<Record<string, EditOverride>>(
    {},
  );
  const [pendingDelete, setPendingDelete] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [editTarget, setEditTarget] = useState<Product | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const busy = pendingDelete || savingEdit;

  const itemIds = useMemo(() => new Set(items.map((item) => item.id)), [items]);

  const isDeletable = useCallback(
    (id: string) => !deletableIds || deletableIds.has(id),
    [deletableIds],
  );

  const mergedItems = useMemo(
    () =>
      items.map((item) => {
        const override = updatedItems[item.id];
        return override && item === override.server ? override.latest : item;
      }),
    [items, updatedItems],
  );

  const visibleItems = useMemo(
    () => mergedItems.filter((item) => !removedIds.has(item.id)),
    [mergedItems, removedIds],
  );

  const selectableItems = useMemo(
    () => visibleItems.filter((item) => isDeletable(item.id)),
    [visibleItems, isDeletable],
  );

  // Drop selections that no longer exist (filter change, navigation, refresh)
  // or are no longer deletable.
  useEffect(() => {
    setSelectedIds((current) => {
      if (current.size === 0) return current;
      const next = new Set(
        [...current].filter((id) => itemIds.has(id) && isDeletable(id)),
      );
      return next.size === current.size ? current : next;
    });
  }, [itemIds, isDeletable]);

  // Once the server confirms a delete, clear the local tombstones for rows that
  // are already gone from fresh props.
  useEffect(() => {
    setRemovedIds((current) => {
      if (current.size === 0) return current;
      const next = new Set([...current].filter((id) => itemIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [itemIds]);

  const clearDeleteSelection = useCallback(() => {
    setSelectedIds(new Set());
    setConfirmOpen(false);
  }, []);

  const exitMode = useCallback(() => {
    if (busy) return;
    setMode("idle");
    clearDeleteSelection();
    setEditTarget(null);
    setEditError(null);
  }, [busy, clearDeleteSelection]);

  // Leaving a mode when the grid empties avoids a dangling bar or dialog.
  useEffect(() => {
    if (busy) return;
    if (mode !== "idle" && visibleItems.length === 0) {
      setMode("idle");
      setSelectedIds(new Set());
      setConfirmOpen(false);
      setEditTarget(null);
      setEditError(null);
    }
  }, [busy, mode, visibleItems.length]);

  // If the editing item is filtered away (category switch, refresh, removal),
  // close its dialog instead of editing a hidden row.
  useEffect(() => {
    if (!editTarget || savingEdit) return;
    if (!visibleItems.some((item) => item.id === editTarget.id)) {
      setEditTarget(null);
      setEditError(null);
    }
  }, [editTarget, savingEdit, visibleItems]);

  useEffect(() => {
    if (mode === "idle") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || busy) return;
      if (confirmOpen || editTarget) {
        // Let the open dialog own Escape while it is visible.
        return;
      }
      exitMode();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, busy, confirmOpen, editTarget, exitMode]);

  const enterDelete = useCallback(() => {
    if (busy) return;
    setEditTarget(null);
    setEditError(null);
    setSelectedIds(new Set());
    setConfirmOpen(false);
    setMode("delete");
  }, [busy]);

  const enterEdit = useCallback(() => {
    if (busy) return;
    clearDeleteSelection();
    setMode("edit");
  }, [busy, clearDeleteSelection]);

  const toggle = useCallback(
    (id: string) => {
      if (mode !== "delete" || !isDeletable(id)) return;
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [mode, isDeletable],
  );

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(selectableItems.map((item) => item.id)));
  }, [selectableItems]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const requestDelete = useCallback(() => {
    if (mode !== "delete" || pendingDelete || selectedIds.size === 0) return;
    setConfirmOpen(true);
  }, [mode, pendingDelete, selectedIds.size]);

  const confirmDelete = useCallback(async () => {
    const ids = [...selectedIds].filter(
      (id) => itemIds.has(id) && isDeletable(id),
    );
    if (ids.length === 0 || pendingDelete) return;

    setPendingDelete(true);
    try {
      const deleted = new Set<string>();
      const missing = new Set<string>();
      let errorMessage: string | null = null;
      let sessionExpired = false;

      // The API accepts at most 50 ids per call. Chunk so "Select all" works on
      // storefronts with larger catalogues too.
      for (let start = 0; start < ids.length; start += DELETE_CHUNK_SIZE) {
        const chunk = ids.slice(start, start + DELETE_CHUNK_SIZE);
        try {
          const result = await apiFetch<{
            deletedIds: string[];
            missingIds?: string[];
            count: number;
          }>("/api/v1/products/batch-delete", {
            method: "POST",
            body: JSON.stringify({ ids: chunk }),
          });
          for (const id of result.deletedIds ?? []) {
            deleted.add(id);
          }
          for (const id of result.missingIds ?? []) {
            missing.add(id);
          }
        } catch (error: unknown) {
          if (error instanceof ApiError && error.status === 401) {
            sessionExpired = true;
            break;
          }
          errorMessage ??=
            error instanceof ApiError
              ? `${error.message} (${error.status})`
              : "Could not reach the Belpatri API.";
        }
      }

      const resolved = new Set<string>();
      for (const id of ids) {
        if (deleted.has(id) || missing.has(id)) {
          resolved.add(id);
        }
      }
      const deletedCount = ids.filter(
        (id) => deleted.has(id) && !missing.has(id),
      ).length;
      const missingCount = ids.filter((id) => missing.has(id)).length;
      const failedCount = ids.length - resolved.size;

      const cart = useCartStore.getState();
      for (const item of visibleItems) {
        if (resolved.has(item.id)) {
          cart.remove(item.market, item.id);
        }
      }

      setRemovedIds((current) => {
        const next = new Set(current);
        for (const id of resolved) next.add(id);
        return next;
      });
      setUpdatedItems((current) => {
        if (Object.keys(current).length === 0 || resolved.size === 0) {
          return current;
        }
        const next = { ...current };
        for (const id of resolved) delete next[id];
        return next;
      });
      setSelectedIds((current) => {
        const next = new Set(current);
        for (const id of resolved) next.delete(id);
        return next;
      });

      if (deletedCount > 0) {
        const descriptionParts: string[] = [];
        if (failedCount > 0) {
          descriptionParts.push(`${deletedCount} permanently removed`);
          descriptionParts.push(`${failedCount} could not be deleted`);
        } else {
          descriptionParts.push(
            `${deletedCount} listing${deletedCount === 1 ? "" : "s"} permanently removed from the catalogue.`,
          );
          if (missingCount > 0) {
            descriptionParts.push(`${missingCount} already gone.`);
          }
        }
        toast.success("Selected listings deleted", {
          description: descriptionParts.join(" "),
        });
      } else if (missingCount > 0) {
        toast.success("Listings already gone", {
          description: `${missingCount} listing${missingCount === 1 ? " was" : "s were"} already removed from the catalogue.`,
        });
      }

      setConfirmOpen(false);

      if (sessionExpired) {
        toast.error("Session expired", {
          description: "Sign in again to delete the remaining listings.",
        });
        redirectToSignIn(router, pathname);
        return;
      }

      if (failedCount > 0) {
        toast.error("Some listings were not deleted", {
          description:
            errorMessage ??
            `${failedCount} listing${failedCount === 1 ? "" : "s"} stayed selected. Please try again.`,
        });
      } else {
        setMode("idle");
      }

      router.refresh();
    } catch (error: unknown) {
      toast.error("Delete failed", {
        description:
          error instanceof ApiError
            ? `${error.message} (${error.status})`
            : "Could not reach the Belpatri API.",
      });
    } finally {
      setPendingDelete(false);
    }
  }, [
    selectedIds,
    itemIds,
    isDeletable,
    pendingDelete,
    apiFetch,
    visibleItems,
    router,
    pathname,
  ]);

  const openEdit = useCallback(
    (product: Product) => {
      if (mode !== "edit" || busy) return;
      setEditError(null);
      setEditTarget(product);
    },
    [mode, busy],
  );

  const closeEdit = useCallback(() => {
    if (savingEdit) return;
    setEditTarget(null);
    setEditError(null);
  }, [savingEdit]);

  const saveEdit = useCallback(
    async (values: ListingItemValues) => {
      if (!editTarget || savingEdit) return;

      const validation = validateListingItem(values);
      if (validation) {
        setEditError(validation);
        return;
      }

      setSavingEdit(true);
      setEditError(null);
      try {
        await apiFetch<{ id: string }>(
          `/api/v1/products/${editTarget.id}`,
          {
            method: "PATCH",
            body: JSON.stringify(toApiItem(values)),
          },
        );

        const latest = applyListingValues(editTarget, values);
        const serverSnapshot =
          items.find((item) => item.id === editTarget.id) ?? editTarget;
        setUpdatedItems((current) => ({
          ...current,
          [editTarget.id]: { server: serverSnapshot, latest },
        }));
        toast.success("Listing updated", {
          description: `${latest.title} has been saved.`,
        });
        setEditTarget(null);
        router.refresh();
      } catch (error: unknown) {
        if (error instanceof ApiError && error.status === 401) {
          toast.error("Session expired", {
            description: "Sign in again to edit listings.",
          });
          setEditTarget(null);
          redirectToSignIn(router, pathname);
        } else {
          setEditError(
            error instanceof ApiError
              ? `${error.message} (${error.status})`
              : "Could not reach the Belpatri API.",
          );
        }
      } finally {
        setSavingEdit(false);
      }
    },
    [editTarget, savingEdit, apiFetch, items, router, pathname],
  );

  const allSelected =
    selectableItems.length > 0 &&
    selectableItems.every((item) => selectedIds.has(item.id));

  const value = useMemo<ListingActionsContextValue>(
    () => ({
      mode,
      busy,
      visibleItems,
      selectedIds,
      allSelected,
      isSelected: (id: string) => selectedIds.has(id),
      toggle,
      enterDelete,
      enterEdit,
      exitMode,
      selectAll,
      clearSelection,
      requestDelete,
      confirmOpen,
      setConfirmOpen,
      confirmDelete,
      openEdit,
    }),
    [
      mode,
      busy,
      visibleItems,
      selectedIds,
      allSelected,
      toggle,
      enterDelete,
      enterEdit,
      exitMode,
      selectAll,
      clearSelection,
      requestDelete,
      confirmOpen,
      confirmDelete,
      openEdit,
    ],
  );

  return (
    <ListingActionsContext.Provider value={value}>
      {children}
      <BulkDeleteDialog />
      {editTarget ? (
        <ListingEditDialog
          key={editTarget.id}
          product={editTarget}
          saving={savingEdit}
          error={editError}
          onClose={closeEdit}
          onSave={saveEdit}
        />
      ) : null}
    </ListingActionsContext.Provider>
  );
}

/** Action row that sits directly below the upload panel. */
export function ListingActionsBar({ signedIn }: { signedIn: boolean }) {
  const {
    mode,
    busy,
    visibleItems,
    selectedIds,
    allSelected,
    enterDelete,
    enterEdit,
    exitMode,
    selectAll,
    clearSelection,
    requestDelete,
  } = useListingActions();

  if (!signedIn || visibleItems.length === 0) return null;

  const count = selectedIds.size;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors",
        mode === "delete"
          ? "border-red-200 bg-red-50/60"
          : mode === "edit"
            ? "border-amber-200 bg-amber-50/60"
            : "border-slate-200 bg-white",
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {mode === "idle" ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:border-red-300 hover:text-red-700"
              onClick={enterDelete}
              disabled={busy}
            >
              <ListChecks className="size-4" />
              Select to delete
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:border-green-300 hover:text-green-800"
              onClick={enterEdit}
              disabled={busy}
            >
              <Pencil className="size-4" />
              Select to edit
            </Button>
          </>
        ) : null}

        {mode === "delete" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl border-slate-300 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50"
            onClick={exitMode}
            disabled={busy}
          >
            <X className="size-4" />
            Cancel selection
          </Button>
        ) : null}

        {mode === "edit" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl border-amber-300 bg-white text-[13px] font-semibold text-amber-900 hover:bg-amber-50"
            onClick={exitMode}
            disabled={busy}
          >
            <X className="size-4" />
            Cancel edit
          </Button>
        ) : null}

        {mode === "delete" && count > 0 ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="rounded-xl text-[13px] font-semibold"
            onClick={requestDelete}
            disabled={busy}
          >
            {pendingIcon(busy)}
            Delete all ({count})
          </Button>
        ) : null}
      </div>

      {mode === "delete" ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <span aria-live="polite" className="font-semibold text-red-800">
            {count} selected
          </span>
          <button
            type="button"
            onClick={allSelected ? clearSelection : selectAll}
            disabled={busy}
            className="rounded-lg px-1.5 py-0.5 font-semibold text-slate-600 transition hover:bg-white hover:text-green-800 disabled:opacity-50"
          >
            {allSelected ? "Clear" : "Select all"}
          </button>
        </div>
      ) : mode === "edit" ? (
        <span className="text-xs font-medium text-amber-900/80">
          Click the pencil on a listing to edit its details. One listing at a
          time.
        </span>
      ) : (
        <span className="text-xs text-slate-500">
          Edit lot details or remove listings permanently from the catalogue.
        </span>
      )}
    </div>
  );
}

/** Shows the spinner only during a delete, which owns the loading state here. */
function pendingIcon(busy: boolean) {
  return busy ? (
    <Loader2 className="size-4 animate-spin" />
  ) : (
    <Trash2 className="size-4" />
  );
}

function BulkDeleteDialog() {
  const {
    confirmOpen,
    setConfirmOpen,
    selectedIds,
    visibleItems,
    busy,
    confirmDelete,
  } = useListingActions();

  const targets = visibleItems.filter((item) => selectedIds.has(item.id));
  const names = targets.map((item) => item.title);
  const preview = names.slice(0, 3).join(", ");
  const extra = names.length - 3;

  return (
    <Dialog
      open={confirmOpen}
      onOpenChange={(open) => {
        if (!open && busy) return;
        setConfirmOpen(open);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-slate-900">
            Delete {targets.length} listing{targets.length === 1 ? "" : "s"}{" "}
            permanently?
          </DialogTitle>
          <DialogDescription>
            {preview
              ? `“${preview}”${extra > 0 ? ` and ${extra} more` : ""} will be removed from the catalogue and the database. This cannot be undone.`
              : "This cannot be undone."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={() => setConfirmOpen(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="rounded-xl"
            onClick={() => void confirmDelete()}
            disabled={busy || targets.length === 0}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Trash2 className="size-4" />
            )}
            Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
