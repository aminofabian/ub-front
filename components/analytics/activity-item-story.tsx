"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  ExternalLink,
  Image as ImageIcon,
  Package,
  Pencil,
  Save,
  Search,
  ShoppingBag,
  TrendingUp,
  Warehouse,
} from "lucide-react";

import { cn } from "@/lib/utils";
import {
  fetchItemSeasonality,
  fetchItemsPage,
  patchItem,
  uploadItemImageFile,
  type ItemActivityResponse,
  type ItemSeasonalityResponse,
  type ItemSummaryRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { ItemSeasonalityChart } from "@/components/analytics/item-seasonality-chart";
import { useDashboard } from "@/components/dashboard-provider";
import { canEditStockLevels } from "@/lib/inventory-access";
import { hasPermission, Permission } from "@/lib/permissions";
import { setCatalogOnHandStock } from "@/lib/set-on-hand-stock";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
const salesHair = "border-[var(--op-rule)]";
const salesHairDivide = "divide-[var(--op-rule-soft)]";

function activityImageSrc(
  imageKey: string | null | undefined,
  size: number,
): string | null {
  const key = imageKey?.trim();
  if (!key) return null;
  if (key.startsWith("http://") || key.startsWith("https://")) return key;
  return `https://res.cloudinary.com/dzqnyh7km/image/upload/w_${size},h_${size},c_fill/${key}`;
}

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function formatQty(n: number | string | null | undefined): string {
  const v = toNum(n);
  if (Number.isInteger(v)) return v.toLocaleString();
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatMoney(n: number | string | null | undefined): string {
  const v = toNum(n);
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatMoneyCompact(n: number | string | null | undefined): string {
  const v = toNum(n);
  if (v === 0) return "0";
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

const PERIOD_CHIPS: {
  key: keyof ItemActivityResponse["periods"];
  revKey: keyof ItemActivityResponse["periods"];
  label: string;
}[] = [
  { key: "todayQty", revKey: "todayRevenue", label: "Today" },
  { key: "yesterdayQty", revKey: "yesterdayRevenue", label: "Yesterday" },
  { key: "last3Qty", revKey: "last3Revenue", label: "3 days" },
  { key: "last7Qty", revKey: "last7Revenue", label: "7 days" },
  { key: "last30Qty", revKey: "last30Revenue", label: "30 days" },
];

function movementLabel(type: string): string {
  switch (type) {
    case "receipt": return "Stocked in";
    case "opening": return "Opening";
    case "transfer_in": return "Transfer in";
    default: return type;
  }
}

/* ------------------------------------------------------------------ */
/*                          Edit Drawer                               */
/* ------------------------------------------------------------------ */
function EditDrawer({
  open,
  onClose,
  activity,
  branchId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  activity: ItemActivityResponse;
  branchId?: string;
  onSaved: (patch: Partial<ItemActivityResponse["summary"]>) => void;
}) {
  const { me, business } = useDashboard();
  const canEditStock = canEditStockLevels(me, business);
  const canEditPrices = hasPermission(me?.permissions, Permission.CatalogItemsWrite);
  const canUploadPhoto =
    canEditPrices || hasPermission(me?.permissions, Permission.StocktakeRun);
  const s = activity.summary;
  const [stock, setStock] = useState(formatQty(s.currentStock));
  const [buying, setBuying] = useState(
    toNum(s.buyingPrice) > 0 ? String(toNum(s.buyingPrice)) : "",
  );
  const [selling, setSelling] = useState(
    toNum(s.sellingPrice) > 0 ? String(toNum(s.sellingPrice)) : "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoSrc = activityImageSrc(s.imageKey, 128);

  const handleSave = useCallback(async () => {
    setError(null);
    setSaving(true);
    try {
      const patch: Partial<ItemActivityResponse["summary"]> = {};
      const tasks: Promise<unknown>[] = [];
      const cur = toNum(s.currentStock);
      const ns = parseFloat(stock);
      const stockChanged =
        !isNaN(ns) && ns >= 0 && Math.abs(ns - cur) > 0.0001 && Boolean(branchId);
      if (stockChanged) {
        if (!canEditStock) {
          setError(
            "Stock edits are turned off for your role. Ask an owner to enable “Allow stock managers to edit stock”, or use Daily Audit / Stock take.",
          );
          return;
        }
        tasks.push(
          setCatalogOnHandStock({
            itemId: s.itemId,
            branchId: branchId!.trim(),
            targetDisplay: ns,
            unitCost: toNum(s.buyingPrice) || 0,
            notes: `Set on-hand from activity to ${formatQty(ns)}`,
          }),
        );
        patch.currentStock = ns;
      }
      const bp = buying ? parseFloat(buying) : undefined;
      const buyingChanged =
        bp !== undefined && !isNaN(bp) && bp !== toNum(s.buyingPrice);
      const sp = selling ? parseFloat(selling) : undefined;
      const sellingChanged =
        sp !== undefined && !isNaN(sp) && sp !== toNum(s.sellingPrice);
      if ((buyingChanged || sellingChanged) && !canEditPrices) {
        setError("You don’t have permission to change buying or selling prices.");
        return;
      }
      if (buyingChanged) {
        tasks.push(patchItem(s.itemId, { buyingPrice: bp }));
        patch.buyingPrice = bp;
      }
      if (sellingChanged) {
        tasks.push(patchItem(s.itemId, { bundlePrice: sp }));
        patch.sellingPrice = sp;
      }
      if (tasks.length === 0) {
        onSaved({});
        return;
      }
      await Promise.all(tasks);
      onSaved(patch);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }, [s, stock, buying, selling, branchId, onSaved, canEditStock, canEditPrices]);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!canUploadPhoto) {
      setError("You don’t have permission to upload product photos.");
      return;
    }
    if (!f.type.startsWith("image/")) {
      setError("Choose a photo (JPG, PNG, or HEIC).");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      // Multipart upload allows stocktake.run (stock managers) — not catalog.items.write.
      const saved = await uploadItemImageFile(s.itemId, f, {
        altText: s.itemName,
        primary: true,
      });
      const nextKey =
        saved.secureUrl?.trim() || saved.publicId?.trim() || null;
      if (nextKey) {
        onSaved({ imageKey: nextKey });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }, [s.itemId, s.itemName, onSaved, canUploadPhoto]);

  const field = (
    label: string,
    val: string,
    set: (v: string) => void,
    hint?: string,
    readOnly?: boolean,
  ) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">
        {label}
      </span>
      <input
        type="number"
        inputMode="decimal"
        step="any"
        value={val}
        readOnly={readOnly}
        onChange={(e) => set(e.target.value)}
        placeholder={hint ?? "—"}
        className={cn(
          "h-8 rounded-[2px] border bg-[var(--op-bg)] px-3.5 text-[16px] font-medium outline-none transition-colors hover:border-[var(--op-rule)] focus-visible:border-[var(--op-accent)] focus-visible:ring-1 focus-visible:ring-[var(--op-accent)]/30 placeholder:text-[var(--op-muted)] read-only:cursor-default read-only:opacity-70 md:h-10 md:text-[13px]",
          salesHair,
        )}
      />
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        side="bottom"
        className="!gap-0 !p-0 md:!inset-y-0 md:!bottom-auto md:!left-auto md:!right-0 md:!h-[100dvh] md:!max-h-[100dvh] md:!w-[min(100%,22rem)] md:!max-w-full md:!rounded-none md:!rounded-l-[2px] md:!border-l md:!border-t-0 md:!pb-[env(safe-area-inset-bottom)] md:!shadow-[-24px_0_80px_-20px_rgba(0,0,0,0.12)] md:data-[state=open]:slide-in-from-right md:data-[state=closed]:slide-out-to-right"
        overlayClassName="bg-black/25 backdrop-blur-[2px]"
        showCloseButton={false}
      >
        <div className="flex justify-center pt-2.5 md:hidden" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-[var(--op-rule)]" />
        </div>
        <div className="flex items-center justify-between border-b border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] px-4 pb-3 pt-1 md:pt-3">
          <div className="min-w-0">
            <DialogTitle className="truncate text-[15px] font-semibold tracking-tight">
              {s.itemName}
            </DialogTitle>
            {s.sku ? (
              <p className="mt-0.5 font-mono text-[10px] text-[var(--op-muted)]">
                {s.sku}
              </p>
            ) : null}
          </div>
          <button
            onClick={onClose}
            className="ml-2 flex size-10 shrink-0 items-center justify-center rounded-[2px] text-[var(--op-muted)] transition-colors hover:bg-[var(--op-bg)] hover:text-[var(--op-ink)] active:scale-95"
            aria-label="Close"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>

        <div className="border-b border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={uploading || !canUploadPhoto}
              onClick={() => fileRef.current?.click()}
              className={cn(
                "group relative flex size-[4.25rem] shrink-0 items-center justify-center overflow-hidden rounded-[2px] border-2 border-dashed bg-[var(--op-bg)] transition-colors active:scale-[0.98] hover:border-[color-mix(in_srgb,var(--op-accent)_45%,transparent)] hover:bg-[color-mix(in_srgb,var(--op-accent)_4%,white)] disabled:opacity-60",
                salesHair,
              )}
            >
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt=""
                  className="absolute inset-0 size-full object-cover"
                />
              ) : (
                <ImageIcon className="size-5 text-[var(--op-muted)] group-hover:text-[var(--op-accent)]/50" />
              )}
              {canUploadPhoto ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-100 md:opacity-0 md:group-hover:bg-black/20 md:group-hover:opacity-100">
                  <span className="flex size-8 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm md:bg-transparent">
                    <Camera className="size-3.5 text-white" />
                  </span>
                </div>
              ) : null}
              {uploading ? (
                <div className="absolute inset-0 flex items-center justify-center bg-background/70">
                  <svg className="size-4 animate-spin text-[var(--op-accent)]" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.2"/><path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></svg>
                </div>
              ) : null}
            </button>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">Photo</p>
              <p className="mt-0.5 text-[12px] text-[var(--op-muted)]">
                {!canUploadPhoto
                  ? "Photo upload not available for your role"
                  : s.imageKey
                    ? "Tap to change"
                    : "Tap to add"}
              </p>
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
          {error ? (
            <div className="rounded-[2px] border border-[#9a2e16]/35 bg-[color-mix(in_srgb,#9a2e16_5%,white)] px-3 py-2.5 text-[12px] font-medium text-[#9a2e16]">
              {error}
            </div>
          ) : null}
          {field(
            "Stock on hand",
            stock,
            setStock,
            formatQty(s.currentStock),
            !canEditStock,
          )}
          <div className="grid grid-cols-2 gap-3">
            {field(
              "Buying price",
              buying,
              setBuying,
              toNum(s.buyingPrice) > 0 ? String(toNum(s.buyingPrice)) : "0",
              !canEditPrices,
            )}
            {field(
              "Selling price",
              selling,
              setSelling,
              toNum(s.sellingPrice) > 0 ? String(toNum(s.sellingPrice)) : "0",
              !canEditPrices,
            )}
          </div>
        </div>

        <div className="border-t border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-3">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[2px] bg-[var(--op-accent)] text-[14px] font-semibold text-white transition-all hover:bg-[#0d6b63] active:scale-[0.98] disabled:opacity-50"
          >
            <Save className="size-4" />
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/*                          Main component                            */
/* ------------------------------------------------------------------ */
export function ActivityItemStory({
  itemId,
  activity,
  loading,
  error,
  itemTypeId,
  branchId,
  onPickItem,
  onSummaryPatched,
}: {
  itemId: string | null;
  activity: ItemActivityResponse | null;
  loading: boolean;
  error: string | null;
  itemTypeId?: string;
  branchId?: string;
  onPickItem: (itemId: string) => void;
  /** Apply edits in place — do not refetch (preserves scroll / selection). */
  onSummaryPatched?: (
    itemId: string,
    patch: Partial<ItemActivityResponse["summary"]>,
  ) => void;
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<ItemSummaryRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [seasonView, setSeasonView] = useState<
    "rolling12" | "thisYear" | "lastYear"
  >("rolling12");
  const [season, setSeason] = useState<ItemSeasonalityResponse | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setSuggestions([]); return; }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setSearching(true);
      try {
        const page = await fetchItemsPage(q, { size: 8, itemTypeId: itemTypeId?.trim() || undefined });
        if (!cancelled) setSuggestions(page.content);
      } catch { if (!cancelled) setSuggestions([]); }
      finally { if (!cancelled) setSearching(false); }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [query, itemTypeId]);

  useEffect(() => {
    if (!itemId) {
      setSeason(null);
      return;
    }
    let cancelled = false;
    void fetchItemSeasonality(itemId, {
      branchId: branchId?.trim() || undefined,
      view: seasonView,
    })
      .then((res) => {
        if (!cancelled) setSeason(res);
      })
      .catch(() => {
        if (!cancelled) setSeason(null);
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, branchId, seasonView]);

  const chartMax = useMemo(() => {
    if (!activity?.daily?.length) return 1;
    return Math.max(1, ...activity.daily.map((d) => toNum(d.qty)));
  }, [activity]);

  const s = activity?.summary;
  const headerImageSrc = activityImageSrc(s?.imageKey, 64);

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--op-muted)]" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a product — e.g. Eggs…"
          className="h-12 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] pl-9 pr-3 text-[16px] text-[var(--op-ink)] outline-none placeholder:text-[var(--op-muted)] focus:border-[var(--op-accent)] sm:h-10 sm:text-sm"
        />
        {query.trim().length >= 2 ? (
          <div
            className={cn(
              "absolute left-0 right-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-[2px] border bg-[var(--op-surface)] shadow-lg",
              salesHair,
            )}
          >
            {searching ? (
              <p className="px-3 py-2.5 text-xs text-[var(--op-muted)]">Searching…</p>
            ) : suggestions.length === 0 ? (
              <p className="px-3 py-2.5 text-xs text-[var(--op-muted)]">No products found.</p>
            ) : (
              <ul>
                {suggestions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-[var(--op-bg)]"
                      onClick={() => { onPickItem(item.id); setQuery(""); setSuggestions([]); }}
                    >
                      <span className="truncate font-medium">{item.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--op-muted)]">{item.sku}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>

      {/* Empty state */}
      {!itemId ? (
        <div
          className={cn(
            "rounded-[2px] border border-dashed bg-[var(--op-bg)] px-6 py-12 text-center",
            salesHair,
          )}
        >
          <Package className="mx-auto size-8 text-[var(--op-muted)]" aria-hidden />
          <p className="mt-3 text-sm font-medium text-[var(--op-ink)]">Pick a product to see its story</p>
          <p className="mt-1 text-xs text-[var(--op-muted)]">Stocking history, sell-through, and how it has been moving day by day.</p>
        </div>
      ) : null}

      {itemId && loading ? (
        <p className="py-8 text-center text-xs text-[var(--op-muted)]">Loading product activity…</p>
      ) : null}

      {itemId && error ? (
        <p className="py-4 text-center text-xs text-[#9a2e16]">{error}</p>
      ) : null}

      {itemId && activity && !loading ? (
        <>
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {headerImageSrc ? (
                <img
                  src={headerImageSrc}
                  alt=""
                  className={cn("size-10 shrink-0 rounded-[2px] border object-cover", salesHair)}
                />
              ) : null}
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-[var(--op-ink)]">{s?.itemName}</h2>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--op-muted)]">{s?.sku || "No SKU"}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 rounded-[2px] border bg-[var(--op-bg)] px-3.5 text-[13px] font-semibold text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] active:scale-[0.98] sm:h-8 sm:px-2.5 sm:text-[11px]",
                  salesHair,
                )}
              >
                <Pencil className="size-3.5 sm:size-3" />
                Edit
              </button>
              <Link
                href={`/products/${s?.itemId}`}
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 rounded-[2px] border bg-[var(--op-bg)] px-3.5 text-[13px] font-semibold text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] sm:h-8 sm:px-2.5 sm:text-[11px]",
                  salesHair,
                )}
              >
                <ExternalLink className="size-3.5 sm:size-3" aria-hidden />
                Open
              </Link>
            </div>
          </div>

          {/* Quick info row: prices + stock */}
          <div className="flex flex-wrap items-center gap-1.5">
            {s?.buyingPrice != null && toNum(s.buyingPrice) > 0 ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border bg-[var(--op-bg)] px-2 py-0.5 font-mono text-[10.5px] tabular-nums",
                  salesHair,
                )}
              >
                <span className="text-[9px] text-[var(--op-muted)]">Buy</span>
                {formatMoneyCompact(s.buyingPrice)}
              </span>
            ) : null}
            {s?.sellingPrice != null && toNum(s.sellingPrice) > 0 ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border bg-[var(--op-bg)] px-2 py-0.5 font-mono text-[10.5px] tabular-nums",
                  salesHair,
                )}
              >
                <span className="text-[9px] text-[var(--op-muted)]">Sell</span>
                {formatMoneyCompact(s.sellingPrice)}
              </span>
            ) : null}
          </div>

          {/* KPIs */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi icon={Warehouse} label="On hand" value={formatQty(s?.currentStock)} />
            <Kpi icon={ShoppingBag} label="Sold today" value={formatQty(activity.periods.todayQty)} hint={formatMoneyCompact(activity.periods.todayRevenue)} />
            <Kpi icon={TrendingUp} label="Avg / day (7d)" value={formatQty(s?.avgUnitsPerDay7d)} />
            <Kpi
              icon={Package}
              label="Sell-through"
              value={s?.sellThroughPct != null ? `${formatQty(s.sellThroughPct)}%` : "—"}
              hint={s?.lastReceiptAt ? `${formatQty(s.soldSinceLastReceipt)} sold since last stock-in` : "No stock-in yet"}
            />
          </div>

          {/* Period chips */}
          <div className="flex flex-wrap gap-2">
            {PERIOD_CHIPS.map((chip) => (
              <div
                key={chip.label}
                className={cn(
                  "min-w-[5.5rem] flex-1 rounded-[2px] border bg-[var(--op-bg)] px-3 py-2",
                  salesHair,
                )}
              >
                <p className="text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">{chip.label}</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{formatQty(activity.periods[chip.key])}</p>
                <p className="font-mono text-[10px] tabular-nums text-[var(--op-muted)]">{formatMoney(activity.periods[chip.revKey])}</p>
              </div>
            ))}
          </div>

          {/* Last stocked */}
          {s?.lastReceiptAt ? (
            <p className="text-[11px] text-[var(--op-muted)]">
              Last stocked{" "}
              <span className="font-medium text-[var(--op-ink)]">
                {new Date(s.lastReceiptAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
              {s.lastReceiptQty != null ? ` · ${formatQty(s.lastReceiptQty)} units` : null}
            </p>
          ) : null}

          {/* Daily chart */}
          <div>
            <p className="mb-2 text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">Daily units sold</p>
            <div className="flex h-28 items-end gap-px sm:gap-0.5" role="img" aria-label="Daily quantity sold chart">
              {activity.daily.map((point) => {
                const qty = toNum(point.qty);
                const h = Math.max(2, (qty / chartMax) * 100);
                const day = new Date(`${point.day}T12:00:00`);
                return (
                  <div key={point.day} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${point.day}: ${formatQty(qty)}`}>
                    <span
                      className={cn(
                        "w-full max-w-[10px] rounded-t-sm transition-colors",
                        qty > 0 ? "bg-[var(--op-accent)]/70 group-hover:bg-[var(--op-accent)]" : "bg-[var(--op-bg)]",
                      )}
                      style={{ height: `${h}%` }}
                    />
                    <span className="mt-1 hidden text-[8px] text-[var(--op-muted)] sm:block">{day.getDate()}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {season ? (
            <div className={cn("rounded-[2px] border bg-[var(--op-bg)] px-3 py-2.5", salesHair)}>
              <ItemSeasonalityChart
                data={season}
                view={seasonView}
                onViewChange={setSeasonView}
              />
              <Link
                href={`${APP_ROUTES.customerSegments}?itemId=${encodeURIComponent(itemId)}&mode=similar`}
                className="mt-2 inline-block text-[11px] font-semibold text-[var(--op-ink)] underline-offset-2 hover:underline"
              >
                Likely buyers of similar products
              </Link>
            </div>
          ) : null}

          {/* Stock-ins + Recent sales */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">Stock-in history</p>
              {activity.stockIns.length === 0 ? (
                <p className="text-xs text-[var(--op-muted)]">No inbound movements recorded.</p>
              ) : (
                <ul
                  className={cn(
                    "divide-y rounded-[2px] border",
                    salesHair,
                    salesHairDivide,
                  )}
                >
                  {activity.stockIns.map((m) => (
                    <li key={m.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-[var(--op-ink)]">{movementLabel(m.movementType)}</p>
                        <p className="text-[10px] text-[var(--op-muted)]">
                          {new Date(m.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        {m.reason || m.notes ? (
                          <p className="mt-0.5 truncate text-[10px] text-[var(--op-muted)]">{m.reason || m.notes}</p>
                        ) : null}
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-[var(--op-accent)]">+{formatQty(m.quantityDelta)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">Recent sales</p>
              {activity.recentSales.length === 0 ? (
                <p className="text-xs text-[var(--op-muted)]">No sale lines in this window.</p>
              ) : (
                <ul
                  className={cn(
                    "divide-y rounded-[2px] border",
                    salesHair,
                    salesHairDivide,
                  )}
                >
                  {activity.recentSales.slice(0, 12).map((s, idx) => (
                    <li key={`${s.saleId}-${idx}`} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-[var(--op-ink)]">
                          {new Date(s.soldAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        <p className="truncate text-[10px] text-[var(--op-muted)]">
                          {s.cashierName || "—"} · {s.paymentMethod}
                          {s.status === "voided" ? " · Voided" : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-[11px] font-semibold tabular-nums">{formatQty(s.quantity)}</p>
                        <p
                          className={cn(
                            "font-mono text-[10px] tabular-nums text-[var(--op-muted)]",
                            s.status === "voided" && "text-[#9a2e16] line-through",
                          )}
                        >
                          {formatMoney(s.lineTotal)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Edit drawer */}
          {editOpen && activity ? (
            <EditDrawer
              open
              activity={activity}
              branchId={branchId}
              onClose={() => setEditOpen(false)}
              onSaved={(patch) => {
                if (Object.keys(patch).length > 0 && activity.summary.itemId) {
                  onSummaryPatched?.(activity.summary.itemId, patch);
                }
                setEditOpen(false);
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Package;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 py-2.5 text-[var(--op-ink)]">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">
        <Icon className="size-3" aria-hidden />
        {label}
      </div>
      <p className="mt-1 font-mono text-lg font-semibold tabular-nums tracking-tight">{value}</p>
      {hint ? <p className="mt-0.5 text-[10px] text-[var(--op-muted)]">{hint}</p> : null}
    </div>
  );
}
