"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { ListChecks, Loader2, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { useAuthState } from "@/components/auth/use-auth-state";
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
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

interface BulkDeleteContextValue {
  mode: boolean;
  pending: boolean;
  visibleItems: Product[];
  selectedIds: Set<string>;
  allSelected: boolean;
  isSelected: (id: string) => boolean;
  toggle: (id: string) => void;
  enter: () => void;
  cancel: () => void;
  selectAll: () => void;
  clearSelection: () => void;
  requestDelete: () => void;
  confirmOpen: boolean;
  setConfirmOpen: (open: boolean) => void;
  confirmDelete: () => Promise<void>;
}

const BulkDeleteContext = createContext<BulkDeleteContextValue | null>(null);

/** Mirrors the backend's MAX_BATCH_SIZE; larger selections are sent in chunks. */
const DELETE_CHUNK_SIZE = 50;

export function useBulkDelete(): BulkDeleteContextValue {
  const value = useContext(BulkDeleteContext);
  if (!value) {
    throw new Error("useBulkDelete must be used inside <BulkDeleteProvider>");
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

/**
 * Shared state for the Select-to-delete bar and the grid it controls.
 * `deletableIds` is optional so future ownership rules can restrict which cards
 * are selectable without touching the bar, animation, or dialog.
 * TODO(phase-2): feed `deletableIds` from listing ownership capabilities
 * (see docs/future/listing-ownership-permissions.md).
 */
export function BulkDeleteProvider({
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

  const [mode, setMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const itemIds = useMemo(() => new Set(items.map((item) => item.id)), [items]);

  const isDeletable = useCallback(
    (id: string) => !deletableIds || deletableIds.has(id),
    [deletableIds],
  );

  const visibleItems = useMemo(
    () => items.filter((item) => !removedIds.has(item.id)),
    [items, removedIds],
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

  // Leaving selection mode when the grid empties avoids a dangling bar.
  useEffect(() => {
    if (mode && visibleItems.length === 0) {
      setMode(false);
      setSelectedIds(new Set());
      setConfirmOpen(false);
    }
  }, [mode, visibleItems.length]);

  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || pending) return;
      if (confirmOpen) {
        // Let the dialog own Escape while the confirmation is open.
        return;
      }
      setMode(false);
      setSelectedIds(new Set());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, pending, confirmOpen]);

  const toggle = useCallback(
    (id: string) => {
      if (!isDeletable(id)) return;
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [isDeletable],
  );

  const enter = useCallback(() => {
    setSelectedIds(new Set());
    setMode(true);
  }, []);

  const cancel = useCallback(() => {
    if (pending) return;
    setMode(false);
    setSelectedIds(new Set());
    setConfirmOpen(false);
  }, [pending]);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(selectableItems.map((item) => item.id)));
  }, [selectableItems]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const requestDelete = useCallback(() => {
    if (pending || selectedIds.size === 0) return;
    setConfirmOpen(true);
  }, [pending, selectedIds.size]);

  const confirmDelete = useCallback(async () => {
    const ids = [...selectedIds].filter((id) => itemIds.has(id) && isDeletable(id));
    if (ids.length === 0 || pending) return;

    setPending(true);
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
      const deletedCount = ids.filter((id) => deleted.has(id) && !missing.has(id)).length;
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
        setMode(false);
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
      setPending(false);
    }
  }, [
    selectedIds,
    itemIds,
    isDeletable,
    pending,
    apiFetch,
    visibleItems,
    router,
    pathname,
  ]);

  const allSelected =
    selectableItems.length > 0 &&
    selectableItems.every((item) => selectedIds.has(item.id));

  const value = useMemo<BulkDeleteContextValue>(
    () => ({
      mode,
      pending,
      visibleItems,
      selectedIds,
      allSelected,
      isSelected: (id: string) => selectedIds.has(id),
      toggle,
      enter,
      cancel,
      selectAll,
      clearSelection,
      requestDelete,
      confirmOpen,
      setConfirmOpen,
      confirmDelete,
    }),
    [
      mode,
      pending,
      visibleItems,
      selectedIds,
      allSelected,
      toggle,
      enter,
      cancel,
      selectAll,
      clearSelection,
      requestDelete,
      confirmOpen,
      confirmDelete,
    ],
  );

  return (
    <BulkDeleteContext.Provider value={value}>
      {children}
      <BulkDeleteDialog />
    </BulkDeleteContext.Provider>
  );
}

/** Slim control row that sits directly below the upload panel. */
export function BulkDeleteBar() {
  const { mode, pending, visibleItems, selectedIds, allSelected, enter, cancel, selectAll, clearSelection, requestDelete } =
    useBulkDelete();
  const { loaded, signedIn } = useAuthState();
  const router = useRouter();
  const pathname = usePathname();

  if (visibleItems.length === 0) return null;

  const count = selectedIds.size;

  const handleStart = () => {
    if (!loaded) return;
    if (!signedIn) {
      redirectToSignIn(router, pathname);
      return;
    }
    enter();
  };

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors",
        mode ? "border-red-200 bg-red-50/60" : "border-slate-200 bg-white",
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(
            "rounded-xl text-[13px] font-semibold",
            mode
              ? "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              : "border-slate-200 bg-white text-slate-700 hover:border-red-300 hover:text-red-700",
          )}
          onClick={mode ? cancel : handleStart}
          disabled={pending}
        >
          {mode ? (
            <X className="size-4" />
          ) : (
            <ListChecks className="size-4" />
          )}
          {mode ? "Cancel selection" : "Select to delete"}
        </Button>

        {mode && count > 0 ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="rounded-xl text-[13px] font-semibold"
            onClick={requestDelete}
            disabled={pending}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Trash2 className="size-4" />
            )}
            Delete all ({count})
          </Button>
        ) : null}
      </div>

      {mode ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <span aria-live="polite" className="font-semibold text-red-800">
            {count} selected
          </span>
          <button
            type="button"
            onClick={allSelected ? clearSelection : selectAll}
            disabled={pending}
            className="rounded-lg px-1.5 py-0.5 font-semibold text-slate-600 transition hover:bg-white hover:text-green-800 disabled:opacity-50"
          >
            {allSelected ? "Clear" : "Select all"}
          </button>
        </div>
      ) : (
        <span className="text-xs text-slate-500">
          Pick lots to remove them permanently from the catalogue.
        </span>
      )}
    </div>
  );
}

function BulkDeleteDialog() {
  const {
    confirmOpen,
    setConfirmOpen,
    selectedIds,
    visibleItems,
    pending,
    confirmDelete,
  } = useBulkDelete();

  const targets = visibleItems.filter((item) => selectedIds.has(item.id));
  const names = targets.map((item) => item.title);
  const preview = names.slice(0, 3).join(", ");
  const extra = names.length - 3;

  return (
    <Dialog
      open={confirmOpen}
      onOpenChange={(open) => {
        if (!open && pending) return;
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
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="rounded-xl"
            onClick={() => void confirmDelete()}
            disabled={pending || targets.length === 0}
          >
            {pending ? (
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
