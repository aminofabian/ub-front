"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  Archive,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Coins,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { APP_ROUTES } from "@/lib/config";
import {
  SUPPLIER_PULSE_TONES,
  filterSupplierPulseRows,
  formatPulseElapsed,
  pulseBatchProfit,
  sortSupplierPulseRows,
  type SupplierPulse,
  type SupplierPulseCell,
  type SupplierPulseFilter,
  type SupplierPulseProfit,
  type SupplierPulseRow,
  type SupplierPulseSort,
  type SupplierPulseTone,
} from "@/lib/supplier-batch-pulse";
import { cn } from "@/lib/utils";

import styles from "./supplier-batch-pulse.module.css";

const TONE_CLASS: Record<SupplierPulseTone, string> = {
  behind: styles.toneBehind,
  working: styles.toneWorking,
  turning: styles.toneTurning,
  almost: styles.toneAlmost,
  resolved: styles.toneResolved,
};

const FILTER_LABELS: Record<SupplierPulseFilter, string> = {
  all: "All suppliers",
  attention: "Needs a look",
  almost: "Nearly there",
  resolved: "Latest resolved",
};

const SORT_LABELS: Record<SupplierPulseSort, string> = {
  attention: "Watch first",
  strongest: "Strongest average",
  profit: "Most profitable",
  loss: "Biggest loss first",
  recent: "Newest delivery",
  name: "Supplier A–Z",
};

const NAIROBI_TIME_ZONE = "Africa/Nairobi";

function shortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    timeZone: NAIROBI_TIME_ZONE,
  }).format(date);
}

function longDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: NAIROBI_TIME_ZONE,
  }).format(date);
}

function timeLabel(value: Date): string {
  return new Intl.DateTimeFormat("en-KE", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: NAIROBI_TIME_ZONE,
  }).format(value);
}

function quantity(value: number | string | null | undefined): string {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return numeric.toLocaleString("en-KE", { maximumFractionDigits: 2 });
}

function shillings(value: number | string | null | undefined): string {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return `KES ${numeric.toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;
}

function signedShillings(value: number): string {
  const rounded = Math.round(value);
  const amount = Math.abs(rounded).toLocaleString("en-KE");
  if (rounded > 0) return `+KES ${amount}`;
  if (rounded < 0) return `−KES ${amount}`;
  return "KES 0";
}

function profitMarginLabel(profit: SupplierPulseProfit): string {
  if (profit.marginPercent == null) return "No revenue yet";
  const sign =
    profit.marginPercent > 0 ? "+" : profit.marginPercent < 0 ? "−" : "";
  return `${sign}${Math.abs(profit.marginPercent)}% margin`;
}

function moneyToneClass(value: number): string {
  return value > 0
    ? styles.moneyPositive
    : value < 0
      ? styles.moneyNegative
      : styles.moneyNeutral;
}

function cellAriaLabel(row: SupplierPulseRow, cell: SupplierPulseCell): string {
  const profit = pulseBatchProfit(cell.batch);
  return `${row.supplierName}, batch ${cell.batch.batchNumber}, ${cell.percent}% sold, ${cell.statusLabel}. Net profit ${signedShillings(profit.netProfit)}. Open batch detail.`;
}

function cellTitle(cell: SupplierPulseCell): string {
  const name = cell.batch.batchName
    ? `${cell.batch.batchNumber} · ${cell.batch.batchName}`
    : cell.batch.batchNumber;
  const profit = pulseBatchProfit(cell.batch);
  return `${name} · received ${shortDate(cell.batch.receivedAt)} · ${cell.percent}% sold · net profit ${signedShillings(profit.netProfit)}`;
}

function Legend() {
  return (
    <ul className={styles.legend} aria-label="Colour key">
      <li className={styles.legendCaption}>Colour key</li>
      {SUPPLIER_PULSE_TONES.map((item) => (
        <li key={item.tone} className={styles.legendItem}>
          <span
            className={cn(styles.swatch, TONE_CLASS[item.tone])}
            aria-hidden="true"
          />
          {item.label}
          <span className={styles.legendRange}>· {item.range}</span>
        </li>
      ))}
    </ul>
  );
}

function ProfitOverview({
  rows,
  summary,
  windowSize,
}: {
  rows: SupplierPulseRow[];
  summary: SupplierPulse["summary"];
  windowSize: number;
}) {
  const best = rows[0] ?? null;
  const worst = rows[rows.length - 1] ?? null;
  const bestInBlack = Boolean(best && best.profit.netProfit > 0);
  const worstInRed = Boolean(worst && worst.profit.netProfit < 0);

  return (
    <section
      className={styles.profitBand}
      aria-label="Profit on the last ten deliveries"
    >
      <div className={styles.profitTotal}>
        <span className={styles.profitKicker}>
          <Coins size={12} aria-hidden="true" />
          Net profit · last {windowSize} each
        </span>
        <strong
          className={cn(
            styles.profitBig,
            summary.profit.netProfit < 0
              ? styles.profitBigLoss
              : styles.profitBigGain,
          )}
        >
          {signedShillings(summary.profit.netProfit)}
        </strong>
        <span className={styles.profitNote}>
          {profitMarginLabel(summary.profit)} · {summary.profitableSuppliers} of{" "}
          {summary.supplierCount} suppliers in the black
        </span>
      </div>

      <div className={styles.profitSpot} data-tone="gain">
        <span className={styles.profitSpotHead}>
          <TrendingUp size={13} aria-hidden="true" />
          {bestInBlack ? "Most money made" : "Closest to profit"}
        </span>
        {best ? (
          <>
            <strong className={styles.profitSpotName}>
              {best.supplierName}
            </strong>
            <span
              className={cn(
                styles.profitSpotValue,
                moneyToneClass(best.profit.netProfit),
              )}
            >
              {signedShillings(best.profit.netProfit)}
            </span>
            <span className={styles.profitSpotNote}>
              {profitMarginLabel(best.profit)} · {best.profitableBatches} of{" "}
              {best.batchCount} batches in profit
            </span>
          </>
        ) : null}
      </div>

      <div className={styles.profitSpot} data-tone="loss">
        <span className={styles.profitSpotHead}>
          <TrendingDown size={13} aria-hidden="true" />
          {worstInRed ? "Biggest loss" : "No one in the red"}
        </span>
        {worstInRed && worst ? (
          <>
            <strong className={styles.profitSpotName}>
              {worst.supplierName}
            </strong>
            <span
              className={cn(
                styles.profitSpotValue,
                moneyToneClass(worst.profit.netProfit),
              )}
            >
              {signedShillings(worst.profit.netProfit)}
            </span>
            <span className={styles.profitSpotNote}>
              {profitMarginLabel(worst.profit)} · {worst.lossBatches} of{" "}
              {worst.batchCount} batches in the red
            </span>
          </>
        ) : (
          <>
            <strong className={styles.profitSpotCalm}>All clear</strong>
            <span className={styles.profitSpotNote}>
              Every supplier is in the black over their last {windowSize}{" "}
              deliveries.
            </span>
          </>
        )}
      </div>
    </section>
  );
}

function ProfitLadder({
  rows,
  windowSize,
}: {
  rows: SupplierPulseRow[];
  windowSize: number;
}) {
  const maxAbs = Math.max(
    1,
    ...rows.map((row) => Math.abs(row.profit.netProfit)),
  );

  return (
    <section
      className={styles.ladderSection}
      aria-labelledby="profit-ladder-title"
    >
      <div className={styles.ladderHead}>
        <div>
          <h2 id="profit-ladder-title" className={styles.ladderTitle}>
            The margin ladder
          </h2>
          <p className={styles.ladderCopy}>
            Net profit across each supplier&apos;s last {windowSize} deliveries,
            after full landed cost and extras. Losses sit left of zero.
          </p>
        </div>
        <span className={styles.ladderLegend} aria-hidden="true">
          <span>loss</span>
          <span className={styles.ladderLegendLine} />
          <span>profit</span>
        </span>
      </div>

      <ol className={styles.ladderList}>
        {rows.map((row, index) => {
          const value = row.profit.netProfit;
          const width = Math.min(50, (Math.abs(value) / maxAbs) * 50);
          return (
            <li
              key={row.id}
              className={cn(
                styles.ladderRow,
                value < 0 && styles.ladderRowLoss,
              )}
            >
              <span className={styles.ladderRank} aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className={styles.ladderWho}>
                <strong className={styles.ladderName}>
                  {row.supplierName}
                </strong>
                <span className={styles.ladderMeta}>
                  {profitMarginLabel(row.profit)} · {row.profitableBatches} of{" "}
                  {row.batchCount} in profit
                </span>
              </div>
              <div className={styles.ladderBar} aria-hidden="true">
                {value !== 0 ? (
                  <span
                    className={
                      value > 0 ? styles.ladderGain : styles.ladderLoss
                    }
                    style={{ width: `${width}%` }}
                  />
                ) : null}
              </div>
              <span
                className={cn(
                  styles.ladderValue,
                  moneyToneClass(value),
                )}
              >
                {signedShillings(value)}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ProfitPeek({
  row,
  cell,
  rect,
}: {
  row: SupplierPulseRow;
  cell: SupplierPulseCell;
  rect: DOMRect;
}) {
  if (typeof document === "undefined") return null;
  const profit = pulseBatchProfit(cell.batch);
  const width = Math.min(20 * 16, window.innerWidth - 24);
  const left = Math.min(
    Math.max(12, rect.left + rect.width / 2 - width / 2),
    window.innerWidth - width - 12,
  );
  const placement = rect.top > 260 ? "top" : "bottom";
  const top = placement === "top" ? rect.top - 10 : rect.bottom + 10;
  const arrowX = Math.max(
    16,
    Math.min(width - 16, rect.left + rect.width / 2 - left),
  );

  return createPortal(
    <div
      className={cn(styles.theme, styles.profitPeek)}
      data-placement={placement}
      data-profit-peek=""
      aria-hidden="true"
      style={
        {
          left,
          top,
          width,
          "--peek-arrow-x": `${arrowX}px`,
        } as CSSProperties
      }
    >
      <div className={styles.peekHead}>
        <span>{row.supplierName}</span>
        <span className={styles.peekBatch}>{cell.batch.batchNumber}</span>
      </div>
      {cell.batch.batchName ? (
        <p className={styles.peekTitle}>{cell.batch.batchName}</p>
      ) : null}
      <div className={styles.peekProfitRow}>
        <span className={styles.peekProfitLabel}>Net profit</span>
        <strong
          className={cn(
            styles.peekProfitValue,
            profit.netProfit < 0
              ? styles.peekProfitLoss
              : styles.peekProfitGain,
          )}
        >
          {signedShillings(profit.netProfit)}
        </strong>
      </div>
      <div className={styles.peekMeta}>
        {profitMarginLabel(profit)} · {cell.percent}% sold ·{" "}
        {cell.statusLabel}
      </div>
      <div className={styles.peekBreakdown}>
        <span>
          Revenue <strong>{shillings(profit.revenue)}</strong>
        </span>
        <span>
          − Batch cost <strong>{shillings(profit.cost)}</strong>
        </span>
        <span>
          − Extras <strong>{shillings(profit.extras)}</strong>
        </span>
      </div>
      <p className={styles.peekFoot}>
        Revenue − full batch cost − extras. Click for the full batch sheet.
      </p>
    </div>,
    document.body,
  );
}

function Cell({
  row,
  cell,
  hit,
  onOpen,
  onPeek,
  onPeekEnd,
}: {
  row: SupplierPulseRow;
  cell: SupplierPulseCell;
  hit: boolean;
  onOpen: () => void;
  onPeek: (rect: DOMRect) => void;
  onPeekEnd: () => void;
}) {
  const ResolutionIcon =
    cell.resolution === "complete"
      ? Check
      : cell.resolution === "closed"
        ? Archive
        : null;

  return (
    <button
      type="button"
      className={cn(
        styles.cell,
        TONE_CLASS[cell.tone],
        hit && styles.cellHit,
      )}
      onClick={onOpen}
      onPointerEnter={(event) => {
        if (
          event.pointerType === "mouse" ||
          event.pointerType === "pen"
        ) {
          onPeek(event.currentTarget.getBoundingClientRect());
        }
      }}
      onPointerLeave={onPeekEnd}
      aria-label={cellAriaLabel(row, cell)}
      aria-haspopup="dialog"
      title={cellTitle(cell)}
      data-tone={cell.tone}
    >
      <span className={styles.cellTop}>
        <span className={styles.cellBatch}>{cell.batch.batchNumber}</span>
        {ResolutionIcon ? (
          <ResolutionIcon className={styles.cellIcon} aria-hidden="true" />
        ) : null}
      </span>
      <span className={styles.cellValue} aria-hidden="true">
        {cell.percent}
        <span className={styles.cellUnit}>%</span>
      </span>
    </button>
  );
}

function BatchDetail({
  row,
  cell,
  open,
  onOpenChange,
  preview,
  detailHref,
}: {
  row: SupplierPulseRow;
  cell: SupplierPulseCell;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: boolean;
  detailHref: string;
}) {
  const initial = Number(cell.batch.totalInitialQuantity);
  const remaining = Number(cell.batch.totalRemainingQuantity);
  const soldUnits =
    Number.isFinite(initial) && Number.isFinite(remaining)
      ? Math.max(0, initial - remaining)
      : null;
  const profit = pulseBatchProfit(cell.batch);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        side="right"
        className={styles.detailSheet}
        overlayClassName="z-40"
        data-pulse-detail=""
      >
        <div className={styles.detailInner}>
          <DialogHeader>
            <span className={styles.detailKicker}>{row.supplierName}</span>
            <DialogTitle className={styles.detailTitle}>
              {cell.batch.batchNumber}
            </DialogTitle>
            <DialogDescription className={styles.detailDesc}>
              {cell.batch.batchName ?? "Supplier delivery"}
            </DialogDescription>
          </DialogHeader>

          <div>
            <span
              className={cn(styles.detailBadge, TONE_CLASS[cell.tone])}
              data-tone={cell.tone}
            >
              {cell.statusLabel}
            </span>
          </div>

          <div
            className={cn(styles.detailHero, TONE_CLASS[cell.tone])}
            data-tone={cell.tone}
          >
            <span className={styles.detailPercent}>
              {cell.percent}
              <span className={styles.detailPercentUnit}>%</span>
            </span>
            <span className={styles.detailStatus}>
              <strong>
                {cell.resolution === "complete"
                  ? "Sold through"
                  : cell.resolution === "closed"
                    ? "Closed by hand"
                    : cell.statusLabel}
              </strong>
              {cell.resolution === "closed" && cell.percent < 100
                ? "Stock was left when this batch was closed."
                : cell.percent >= 100
                  ? "Nothing left on the shelf."
                  : "of this delivery has sold."}
            </span>
          </div>

          <div
            className={cn(styles.detailBar, TONE_CLASS[cell.tone])}
            aria-hidden="true"
            data-tone={cell.tone}
          >
            <span
              className={styles.detailBarFill}
              style={{ transform: `scaleX(${cell.percent / 100})` }}
            />
          </div>

          <div
            className={styles.detailProfit}
            data-sign={
              profit.netProfit < 0
                ? "loss"
                : profit.netProfit > 0
                  ? "gain"
                  : "flat"
            }
          >
            <div className={styles.detailProfitTop}>
              <span className={styles.detailProfitLabel}>Net profit</span>
              <strong
                className={cn(
                  styles.detailProfitValue,
                  moneyToneClass(profit.netProfit),
                )}
              >
                {signedShillings(profit.netProfit)}
              </strong>
              <span className={styles.detailProfitMargin}>
                {profitMarginLabel(profit)}
              </span>
            </div>
            <div className={styles.detailProfitBreak}>
              <div>
                <span>Revenue</span>
                <strong>{shillings(profit.revenue)}</strong>
              </div>
              <div>
                <span>− Batch cost</span>
                <strong>{shillings(profit.cost)}</strong>
              </div>
              <div>
                <span>− Extras</span>
                <strong>{shillings(profit.extras)}</strong>
              </div>
            </div>
            <p className={styles.detailProfitNote}>
              Full landed batch cost is counted even while stock is still on
              the shelf — the same Net Profit shown on the stock batch sheet.
            </p>
          </div>

          <dl className={styles.detailGrid}>
            <div className={styles.detailGridItem}>
              <dt className={styles.detailLabel}>Received</dt>
              <dd className={styles.detailValue}>
                {longDate(cell.batch.receivedAt)}
              </dd>
            </div>
            <div className={styles.detailGridItem}>
              <dt className={styles.detailLabel}>Items</dt>
              <dd className={styles.detailValue}>
                {cell.batch.itemCount.toLocaleString("en-KE")}
              </dd>
            </div>
            <div className={styles.detailGridItem}>
              <dt className={styles.detailLabel}>Units sold</dt>
              <dd className={styles.detailValue}>
                {soldUnits !== null
                  ? `${quantity(soldUnits)} of ${quantity(initial)}`
                  : "—"}
              </dd>
            </div>
            <div className={styles.detailGridItem}>
              <dt className={styles.detailLabel}>Stock left</dt>
              <dd className={styles.detailValue}>{quantity(remaining)}</dd>
            </div>
          </dl>

          {cell.batch.itemNames && cell.batch.itemNames.length > 0 ? (
            <div className={styles.detailItems} aria-label="Items in this batch">
              {cell.batch.itemNames.slice(0, 6).map((name, index) => (
                <span key={`${name}-${index}`} className={styles.detailItem}>
                  {name}
                </span>
              ))}
              {cell.batch.itemCount > 6 ? (
                <span className={styles.detailItem}>
                  +{cell.batch.itemCount - 6} more
                </span>
              ) : null}
            </div>
          ) : null}

          <div className={styles.detailFooter}>
            {preview ? (
              <span className={styles.detailPreview}>
                Preview data · no live batch
              </span>
            ) : (
              <span className={styles.detailPreview}>
                Supplier · {row.supplierName}
              </span>
            )}
            {preview ? null : (
              <Link
                href={`${detailHref}/${encodeURIComponent(cell.batch.id)}`}
                className={styles.detailLink}
              >
                Open batch
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EmptyBoard({
  preview,
  backHref,
}: {
  preview: boolean;
  backHref?: string;
}) {
  return (
    <section className={styles.emptyState} aria-labelledby="pulse-empty-title">
      <span className={styles.emptyMark} aria-hidden="true">
        {Array.from({ length: 20 }, (_, index) => (
          <span key={index} className={styles.emptyMarkCell} />
        ))}
      </span>
      <div>
        <h2 id="pulse-empty-title" className={styles.emptyTitle}>
          No batches to line up yet.
        </h2>
        <p className={styles.emptyCopy}>
          Receive a delivery and it will take its place here, beside every
          other batch from that supplier. The board will keep their last ten.
        </p>
        {preview ? null : (
          <div className={styles.emptyActions}>
            <Link
              href={APP_ROUTES.orderReceive}
              className={styles.emptyLink}
            >
              Receive a delivery
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
            {backHref ? (
              <Link href={backHref} className={styles.emptySecondary}>
                Open stock batches
              </Link>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

export type SupplierPulseBoardProps = {
  pulse: SupplierPulse;
  updatedAt: Date | null;
  branchName?: string | null;
  /** Preview data never links into live batch detail. */
  preview?: boolean;
  backHref?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshElapsedMs?: number;
  refreshProgress?: number;
  refreshError?: string | null;
  onDismissRefreshError?: () => void;
  detailBaseHref?: string;
};

/**
 * Supplier × last-ten-batches heatmap. The first column is the supplier and
 * the ten cells after it are that supplier's latest deliveries, oldest to
 * newest. Clicking any coloured cell opens the batch's detail sheet.
 */
export function SupplierPulseBoard({
  pulse,
  updatedAt,
  branchName,
  preview = false,
  backHref,
  onRefresh,
  refreshing = false,
  refreshElapsedMs = 0,
  refreshProgress = 0,
  refreshError,
  onDismissRefreshError,
  detailBaseHref = APP_ROUTES.inventorySupplyBatches,
}: SupplierPulseBoardProps) {
  const [filter, setFilter] = useState<SupplierPulseFilter>("all");
  const [sort, setSort] = useState<SupplierPulseSort>("attention");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<{
    row: SupplierPulseRow;
    cell: SupplierPulseCell;
  } | null>(null);
  const [peek, setPeek] = useState<{
    row: SupplierPulseRow;
    cell: SupplierPulseCell;
    rect: DOMRect;
  } | null>(null);

  const counts = useMemo(
    () => ({
      all: pulse.rows.length,
      attention: filterSupplierPulseRows(pulse.rows, "attention").length,
      almost: filterSupplierPulseRows(pulse.rows, "almost").length,
      resolved: filterSupplierPulseRows(pulse.rows, "resolved").length,
    }),
    [pulse.rows],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const hasRows = pulse.rows.length > 0;

  const visibleRows = useMemo(() => {
    const filtered = filterSupplierPulseRows(pulse.rows, filter);
    const searched = normalizedQuery
      ? filtered.filter(
          (row) =>
            row.supplierName.toLowerCase().includes(normalizedQuery) ||
            row.cells.some(
              (cell) =>
                cell !== null &&
                (`${cell.batch.batchNumber} ${cell.batch.batchName ?? ""}`)
                  .toLowerCase()
                  .includes(normalizedQuery),
            ),
        )
      : filtered;
    return sortSupplierPulseRows(searched, sort);
  }, [filter, normalizedQuery, pulse.rows, sort]);

  const profitRows = useMemo(
    () => sortSupplierPulseRows(pulse.rows, "profit"),
    [pulse.rows],
  );

  useEffect(() => {
    if (!peek) return;
    const hide = () => setPeek(null);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [peek]);

  const hasNarrowing = filter !== "all" || query.trim().length > 0;
  const nowSlot = pulse.windowSize - 1;
  const { summary } = pulse;
  const isRefreshing = refreshing && Boolean(onRefresh);
  const showProfitInMeta = sort === "profit" || sort === "loss";

  const resetNarrowing = () => {
    setFilter("all");
    setQuery("");
  };

  return (
    <div className={cn(styles.theme, styles.boardRoot)}>
      <header className={styles.hero}>
        {backHref ? (
          <Link href={backHref} className={styles.backLink}>
            <ArrowLeft size={12} aria-hidden="true" />
            Stock batches
          </Link>
        ) : null}

        <div className={styles.heroTop}>
          <div className={styles.heroCopy}>
            <h1 className={styles.title}>
              Batch <span className={styles.titlePulse}>pulse</span>
            </h1>
            <p className={styles.deck}>
              The last ten deliveries for every supplier.{" "}
              <span className={styles.deckStrong}>
                See what sold, what is turning, what is sitting still — and who
                is actually making you money.
              </span>
            </p>
          </div>

          <div className={styles.heroAside}>
            {onRefresh ? (
              <button
                type="button"
                className={styles.refreshButton}
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label={
                  isRefreshing
                    ? "Refreshing the batch board"
                    : "Refresh the batch board"
                }
              >
                <RefreshCw
                  size={14}
                  className={cn(
                    styles.refreshIcon,
                    isRefreshing && styles.spin,
                  )}
                  aria-hidden="true"
                />
                {isRefreshing ? "Still reading…" : "Refresh board"}
              </button>
            ) : null}

            {isRefreshing ? (
              <div className={styles.refreshLive}>
                <span className={styles.srOnly} role="status">
                  Refreshing the batch board.
                </span>
                <div className={styles.refreshLiveTop} aria-hidden="true">
                  <span>Refreshing in place</span>
                  <span className={styles.refreshTime}>
                    {formatPulseElapsed(refreshElapsedMs)}
                  </span>
                </div>
                <span
                  className={styles.refreshMeter}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(refreshProgress)}
                  aria-label="Refreshing supplier batches"
                >
                  <span
                    className={styles.refreshMeterFill}
                    style={{
                      transform: `scaleX(${Math.min(100, Math.max(0, refreshProgress)) / 100})`,
                    }}
                  />
                </span>
              </div>
            ) : updatedAt ? (
              <p className={styles.updated}>
                Updated {timeLabel(updatedAt)} · EAT
              </p>
            ) : (
              <p className={styles.updated}>Not refreshed yet</p>
            )}
          </div>
        </div>

        <div className={styles.heroMeta}>
          <span>
            {summary.supplierCount.toLocaleString("en-KE")}{" "}
            {summary.supplierCount === 1 ? "supplier" : "suppliers"}
          </span>
          <span className={styles.metaDot} aria-hidden="true" />
          <span>
            {summary.batchCount.toLocaleString("en-KE")}{" "}
            {summary.batchCount === 1 ? "batch" : "batches"}
          </span>
          <span className={styles.metaDot} aria-hidden="true" />
          <span>Last {pulse.windowSize} each</span>
          {branchName ? (
            <>
              <span className={styles.metaDot} aria-hidden="true" />
              <span>{branchName}</span>
            </>
          ) : null}
          {preview ? (
            <span className={styles.previewPill}>Preview data</span>
          ) : null}
        </div>

        {refreshError ? (
          <div className={styles.notice} role="status">
            <span>Could not refresh the board. {refreshError}</span>
            {onDismissRefreshError ? (
              <button
                type="button"
                className={styles.noticeAction}
                onClick={onDismissRefreshError}
              >
                Dismiss
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {!hasRows ? (
        <EmptyBoard preview={preview} backHref={backHref} />
      ) : (
        <>
          <section className={styles.statBand} aria-label="Batch pulse at a glance">
            <div className={styles.stat}>
              <span className={styles.statValue}>{summary.averagePercent}%</span>
              <span className={styles.statLabel}>Sell-through</span>
              <span className={styles.statNote}>
                Mean across {summary.batchCount.toLocaleString("en-KE")} recent
                batches
              </span>
            </div>
            <div className={styles.stat}>
              <span
                className={cn(
                  styles.statValue,
                  summary.atRiskSuppliers > 0 && styles.statValueRisk,
                )}
              >
                {summary.atRiskSuppliers}
              </span>
              <span className={styles.statLabel}>Suppliers to watch</span>
              <span className={styles.statNote}>
                At least one batch under 50%
              </span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>
                {summary.nearlyThereBatches}
              </span>
              <span className={styles.statLabel}>Nearly home</span>
              <span className={styles.statNote}>Batches at 80–99% sold</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>
                {summary.resolvedBatches}
              </span>
              <span className={styles.statLabel}>Resolved</span>
              <span className={styles.statNote}>Complete or closed out</span>
            </div>
          </section>

          <ProfitOverview
            rows={profitRows}
            summary={summary}
            windowSize={pulse.windowSize}
          />

          <section className={styles.panel} aria-label="Suppliers and their last ten batches">
            <div className={styles.panelTop}>
              <Legend />
              <div className={styles.panelTopRight}>
                <span className={styles.profitHint}>
                  <Coins size={11} aria-hidden="true" />
                  Hover or tap a tile for net profit
                </span>
                <span className={styles.oldestNewest} aria-hidden="true">
                  oldest
                  <span className={styles.oldestNewestLine} />
                  newest
                  <span className={styles.swipeHint}>· swipe →</span>
                </span>
              </div>
            </div>

            <div className={styles.toolbar}>
              <div
                className={styles.filterGroup}
                role="group"
                aria-label="Filter suppliers"
              >
                {(
                  ["all", "attention", "almost", "resolved"] as SupplierPulseFilter[]
                ).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={styles.filterChip}
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {FILTER_LABELS[key]}
                    <span className={styles.filterCount}>{counts[key]}</span>
                  </button>
                ))}
              </div>

              <div className={styles.tools}>
                <label className={styles.searchBox}>
                  <span className={styles.srOnly}>Find a supplier or batch</span>
                  <Search className={styles.searchIcon} aria-hidden="true" />
                  <input
                    type="search"
                    className={styles.searchInput}
                    placeholder="Supplier or batch #"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <label>
                  <span className={styles.srOnly}>Order suppliers</span>
                  <select
                    className={styles.sortSelect}
                    value={sort}
                    onChange={(event) =>
                      setSort(event.target.value as SupplierPulseSort)
                    }
                    aria-label="Order suppliers"
                  >
                    {(
                      [
                        "attention",
                        "strongest",
                        "profit",
                        "loss",
                        "recent",
                        "name",
                      ] as SupplierPulseSort[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {SORT_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {visibleRows.length === 0 ? (
              <div className={styles.noRows}>
                <h2 className={styles.noRowsTitle}>No suppliers in this cut.</h2>
                <p className={styles.noRowsCopy}>
                  No supplier on the board matches that search and filter.
                  Widen the view to see all {summary.supplierCount} again.
                </p>
                {hasNarrowing ? (
                  <button
                    type="button"
                    className={styles.resetButton}
                    onClick={resetNarrowing}
                  >
                    Clear filters
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <div className={styles.matrixScroll}>
                  <table className={styles.matrix}>
                    <caption className={styles.srOnly}>
                      Each supplier&apos;s last {pulse.windowSize} batches, oldest
                      to newest. The colour of a cell shows how much of that
                      batch has sold. Select a cell to see the batch detail.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className={styles.cornerHead}>
                          Supplier
                          <span className={styles.cornerHeadHint}>
                            last {pulse.windowSize}, by delivery
                          </span>
                        </th>
                        {Array.from({ length: pulse.windowSize }, (_, index) => (
                          <th
                            key={index}
                            scope="col"
                            className={cn(index === nowSlot && styles.nowHead)}
                            aria-label={
                              index === nowSlot
                                ? "Latest batch"
                                : `${nowSlot - index} batches back`
                            }
                          >
                            {index === nowSlot ? (
                              <span className={styles.nowLabel}>Now</span>
                            ) : (
                              `${nowSlot - index} back`
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row, rowIndex) => (
                        <tr
                          key={row.id}
                          className={styles.matrixRow}
                          style={
                            {
                              "--row-index": rowIndex,
                            } as CSSProperties
                          }
                        >
                          <th scope="row" className={styles.supplierCell}>
                            <span className={styles.supplierName}>
                              {row.supplierName}
                            </span>
                            <span className={styles.supplierMeta}>
                              <span>
                                {row.averagePercent ?? "—"}% avg
                              </span>
                              {showProfitInMeta ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={cn(
                                      styles.supplierProfit,
                                      moneyToneClass(row.profit.netProfit),
                                    )}
                                  >
                                    {signedShillings(row.profit.netProfit)}
                                  </span>
                                </>
                              ) : null}
                              {row.atRisk > 0 ? (
                                <span className={styles.riskFlag}>
                                  · {row.atRisk} behind
                                </span>
                              ) : row.nearlyThere > 0 ? (
                                <span>
                                  · {row.nearlyThere} nearly there
                                </span>
                              ) : row.resolved > 0 ? (
                                <span>· {row.resolved} resolved</span>
                              ) : null}
                            </span>
                          </th>
                          {row.cells.map((cell, cellIndex) => (
                            <td key={cellIndex} className={styles.cellSlot}>
                              {cell ? (
                                <Cell
                                  row={row}
                                  cell={cell}
                                  hit={
                                    normalizedQuery.length > 0 &&
                                    `${cell.batch.batchNumber} ${cell.batch.batchName ?? ""}`
                                      .toLowerCase()
                                      .includes(normalizedQuery)
                                  }
                                  onOpen={() => {
                                    setPeek(null);
                                    setSelected({ row, cell });
                                  }}
                                  onPeek={(rect) =>
                                    setPeek({ row, cell, rect })
                                  }
                                  onPeekEnd={() => setPeek(null)}
                                />
                              ) : (
                                <>
                                  <span
                                    className={styles.emptyCell}
                                    aria-hidden="true"
                                  >
                                    —
                                  </span>
                                  <span className={styles.srOnly}>
                                    No batch in this slot
                                  </span>
                                </>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={styles.panelFoot}>
                  <span>
                    <span className={styles.panelFootStrong}>
                      {visibleRows.length.toLocaleString("en-KE")} of{" "}
                      {summary.supplierCount.toLocaleString("en-KE")}
                    </span>{" "}
                    suppliers shown. Blank slots mean fewer than{" "}
                    {pulse.windowSize} batches on record. A batch closed
                    before selling through stays green at its recorded
                    percentage. Hover a tile for its net profit; click for the
                    full batch sheet.
                  </span>
                  <span className={styles.scrollHint}>
                    Swipe sideways for every batch →
                  </span>
                </div>
              </>
            )}
          </section>

          <ProfitLadder rows={profitRows} windowSize={pulse.windowSize} />
        </>
      )}

      {selected ? (
        <BatchDetail
          row={selected.row}
          cell={selected.cell}
          open={Boolean(selected)}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
          preview={preview}
          detailHref={detailBaseHref}
        />
      ) : null}

      {peek ? (
        <ProfitPeek
          row={peek.row}
          cell={peek.cell}
          rect={peek.rect}
        />
      ) : null}
    </div>
  );
}
