"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Loader2,
  PackageOpen,
  RefreshCw,
  Search,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { APP_ROUTES } from "@/lib/config";
import type {
  RestockAcceptResponse,
  RestockCreatedPoRecord,
  RestockRunRecord,
  RestockSuggestionRecord,
} from "@/lib/api";
import {
  buildOrderRunModel,
  filterOrderRunStops,
  isOrderRunActive,
  orderRunDateParts,
  orderRunNumber,
  orderRunOnHand,
  orderRunReasonLabel,
  orderRunSuggestedQty,
  orderRunTodayIso,
  orderRunUrgency,
  sortOrderRunStops,
  type OrderRunSort,
  type OrderRunStop,
} from "@/lib/order-run";
import { cn } from "@/lib/utils";

import styles from "./order-run.module.css";

const MAX_CARD_LINES = 3;

const SORT_LABELS: Record<OrderRunSort, string> = {
  urgent: "Emptiest shelf first",
  value: "Largest estimate first",
  name: "Supplier A–Z",
};

function quantityLabel(value: number): string {
  return value.toLocaleString("en-KE", { maximumFractionDigits: 2 });
}

function moneyLabel(value: number, currency: string): string {
  return `${currency} ${Math.max(0, Math.round(value)).toLocaleString("en-KE")}`;
}

function timeLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-KE", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Nairobi",
  }).format(date);
}

function leadTimeLabel(days: number | null): string {
  if (days == null) return "Lead time not set";
  if (days === 0) return "Leads same day";
  return `Leads in ${days} day${days === 1 ? "" : "s"}`;
}

function lineKicker(line: RestockSuggestionRecord): string {
  return orderRunUrgency(line) === "empty"
    ? "Out now"
    : orderRunReasonLabel(line);
}

function lineHint(line: RestockSuggestionRecord): string {
  const bits: string[] = [];
  if (line.itemTypeName) bits.push(line.itemTypeName);
  if (line.aisleCode) bits.push(`Aisle ${line.aisleCode}`);
  else if (line.aisleName) bits.push(line.aisleName);
  const inbound = orderRunNumber(line.inbound) ?? 0;
  if (inbound > 0) bits.push(`+${quantityLabel(inbound)} inbound`);
  if (line.packSize) bits.push(`Pack ${quantityLabel(orderRunNumber(line.packSize) ?? 0)}`);
  return bits.join(" · ");
}

function useVisibleStops(
  stops: OrderRunStop[],
  query: string,
  sort: OrderRunSort,
): OrderRunStop[] {
  return useMemo(
    () =>
      sortOrderRunStops(
        filterOrderRunStops(stops, query),
        sort,
      ),
    [query, sort, stops],
  );
}

function RunDayTag({ runDate }: { runDate: string | null | undefined }) {
  const parts = orderRunDateParts(runDate);
  if (!parts) return null;
  return (
    <div className={styles.dayTag} aria-hidden="true">
      <span className={styles.dayTagWeekday}>{parts.weekday}</span>
      <span className={styles.dayTagDay}>{parts.day}</span>
      <span className={styles.dayTagMonth}>{parts.month}</span>
    </div>
  );
}

function BackLink({ href }: { href: string }) {
  return (
    <Link href={href} className={styles.backLink}>
      <ArrowLeft size={12} aria-hidden="true" />
      Out of stock
    </Link>
  );
}

function Stat({ value, label, note, money }: {
  value: string;
  label: string;
  note: string;
  money?: { currency: string; amount: string };
}) {
  return (
    <div className={styles.stat}>
      {money ? (
        <span className={styles.statValue}>
          <span className={styles.statCurrency}>{money.currency}</span>
          {money.amount}
        </span>
      ) : (
        <span className={styles.statValue}>{value}</span>
      )}
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statNote}>{note}</span>
    </div>
  );
}

function RunStats({
  run,
  model,
}: {
  run: RestockRunRecord;
  model: ReturnType<typeof buildOrderRunModel>;
}) {
  const { summary } = model;
  const currency = run.currency || "KES";
  return (
    <section className={styles.statBand} aria-label="Order run at a glance">
      <Stat
        value={quantityLabel(summary.stopCount)}
        label="Stops to order"
        note={
          summary.draftedStopCount > 0
            ? `${summary.draftedStopCount} of ${summary.totalStopCount} already drafted`
            : "suppliers with a short shelf"
        }
      />
      <Stat
        value={quantityLabel(summary.emptyCount)}
        label="Empty lines"
        note="nothing left on the shelf"
      />
      <Stat
        value={quantityLabel(summary.units)}
        label="Units to order"
        note="from the suggested quantities"
      />
      <Stat
        value={moneyLabel(summary.estimatedTotal, currency)}
        label="Estimated outlay"
        note={
          summary.missingCostCount > 0
            ? `${summary.missingCostCount} line${summary.missingCostCount === 1 ? "" : "s"} missing cost`
            : "at recorded unit cost"
        }
        money={{
          currency,
          amount: Math.max(0, Math.round(summary.estimatedTotal)).toLocaleString(
            "en-KE",
          ),
        }}
      />
    </section>
  );
}

function StopCard({
  stop,
  index,
  currency,
  canAct,
  onReview,
}: {
  stop: OrderRunStop;
  index: number;
  currency: string;
  canAct: boolean;
  onReview: () => void;
}) {
  const lines = stop.pending.slice(0, MAX_CARD_LINES);
  const remaining = stop.pending.length - lines.length;
  return (
    <article
      className={cn(
        styles.stopCard,
        stop.emptyCount > 0 ? styles.stopCardEmpty : styles.stopCardLow,
      )}
      aria-labelledby={`order-stop-${index}`}
      style={{ "--stop-index": index } as CSSProperties}
    >
      <header className={styles.stopHead}>
        <span className={styles.stopNo} aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className={styles.stopHeadMain}>
          <h3 id={`order-stop-${index}`} className={styles.supplierName}>
            {stop.supplierName}
          </h3>
          <p className={styles.stopMeta}>
            <span>{leadTimeLabel(stop.leadTimeDays)}</span>
            <span className={styles.stopMetaDot} aria-hidden="true" />
            <span>
              {quantityLabel(stop.pendingUnits)} units ·{" "}
              {quantityLabel(stop.pendingLineCount)} lines
            </span>
          </p>
        </div>
        <div className={styles.urgencyChips} aria-label="What needs ordering">
          {stop.emptyCount > 0 ? (
            <span className={cn(styles.urgencyChip, styles.urgencyEmpty)}>
              {stop.emptyCount} empty
            </span>
          ) : null}
          {stop.lowCount > 0 ? (
            <span className={cn(styles.urgencyChip, styles.urgencyLow)}>
              {stop.lowCount} low
            </span>
          ) : null}
        </div>
      </header>

      <ul className={styles.lineList}>
        {lines.map((line) => (
          <li key={line.id} className={styles.line}>
            <span
              className={styles.lineDot}
              data-urgency={orderRunUrgency(line)}
              aria-hidden="true"
            />
            <div className={styles.lineMain}>
              <strong className={styles.lineName}>
                {line.itemName}
                {line.variantName ? (
                  <span className={styles.lineVariant}>
                    {" "}
                    · {line.variantName}
                  </span>
                ) : null}
              </strong>
              <span className={styles.lineMeta}>
                <span
                  className={styles.lineKicker}
                  data-urgency={orderRunUrgency(line)}
                >
                  {lineKicker(line)}
                </span>
                {line.itemSku ? (
                  <>
                    <span className={styles.lineMetaDot} aria-hidden="true" />
                    <span className={styles.lineSku}>{line.itemSku}</span>
                  </>
                ) : null}
                {lineHint(line) ? (
                  <>
                    <span className={styles.lineMetaDot} aria-hidden="true" />
                    <span>{lineHint(line)}</span>
                  </>
                ) : null}
              </span>
            </div>
            <span className={styles.lineOnHand}>
              <span
                className={styles.onHandValue}
                data-urgency={orderRunUrgency(line)}
                aria-hidden="true"
              >
                {quantityLabel(orderRunOnHand(line))}
              </span>
              <span className={styles.onHandLabel} aria-hidden="true">
                on shelf
              </span>
              <span className={styles.srOnly}>
                {quantityLabel(orderRunOnHand(line))} on shelf.
              </span>
            </span>
            <span className={styles.lineOrder}>
              <span className={styles.orderLabel} aria-hidden="true">
                order
              </span>
              <span className={styles.orderValue} aria-hidden="true">
                +{quantityLabel(orderRunSuggestedQty(line))}
              </span>
              <span className={styles.srOnly}>
                Suggested order {quantityLabel(orderRunSuggestedQty(line))} units.
              </span>
            </span>
          </li>
        ))}
      </ul>

      {remaining > 0 ? (
        <button
          type="button"
          className={styles.moreLines}
          onClick={onReview}
        >
          +{remaining} more line{remaining === 1 ? "" : "s"}
          <ArrowRight size={12} aria-hidden="true" />
        </button>
      ) : null}

      <footer className={styles.stopFoot}>
        <div className={styles.stopEstimate}>
          <span className={styles.stopEstimateLabel}>Estimate</span>
          <strong className={styles.stopEstimateValue}>
            {stop.missingCostCount === stop.pendingLineCount
              ? "Cost not set"
              : moneyLabel(stop.estimatedTotal, currency)}
          </strong>
          {stop.missingCostCount > 0 &&
          stop.missingCostCount < stop.pendingLineCount ? (
            <span className={styles.stopFootMeta}>
              excludes {stop.missingCostCount} line
              {stop.missingCostCount === 1 ? "" : "s"} with no cost
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className={styles.draftButton}
          onClick={onReview}
          disabled={!canAct}
          title={
            canAct
              ? undefined
              : "You need purchasing write access to draft an order."
          }
        >
          Generate order
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </footer>
    </article>
  );
}

function DraftedCard({
  stop,
  index,
  recentOrders,
  preview,
}: {
  stop: OrderRunStop;
  index: number;
  recentOrders: RestockCreatedPoRecord[];
  preview: boolean;
}) {
  const recent = [...recentOrders]
    .reverse()
    .find((order) => order.supplierId === stop.supplierId);
  const poId = stop.purchaseOrderIds[stop.purchaseOrderIds.length - 1] ?? null;
  const href = poId ? `${APP_ROUTES.order}?po=${encodeURIComponent(poId)}` : null;
  return (
    <article
      className={styles.doneCard}
      aria-labelledby={`order-done-${index}`}
    >
      <span className={styles.doneCheck} aria-hidden="true">
        <Check size={15} />
      </span>
      <div className={styles.doneMain}>
        <h3 id={`order-done-${index}`} className={styles.doneSupplier}>
          {stop.supplierName}
        </h3>
        <p className={styles.doneMeta}>
          {quantityLabel(stop.accepted.length)} line
          {stop.accepted.length === 1 ? "" : "s"} ·{" "}
          {quantityLabel(stop.acceptedUnits)} units drafted
        </p>
      </div>
      <div className={styles.doneStamp} aria-label="Draft order ready">
        <span>Drafted</span>
        {recent?.poNumber ? <strong>{recent.poNumber}</strong> : null}
      </div>
      {!preview && href ? (
        <Link href={href} className={styles.doneLink}>
          Open order
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      ) : (
        <span className={styles.donePreview}>
          {preview ? "Preview draft" : "Draft ready"}
        </span>
      )}
    </article>
  );
}

function DraftAllButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.primaryButton}
      onClick={onClick}
      disabled={disabled}
    >
      <ClipboardList size={15} aria-hidden="true" />
      {label}
      <ArrowRight size={15} aria-hidden="true" className={styles.primaryArrow} />
    </button>
  );
}

function RunHero({
  run,
  model,
  branchName,
  preview,
  canWritePo,
  backHref,
  digestHref,
  refreshing,
  onRefresh,
  onDraftAll,
}: {
  run: RestockRunRecord;
  model: ReturnType<typeof buildOrderRunModel>;
  branchName: string | null | undefined;
  preview: boolean;
  canWritePo: boolean;
  backHref?: string;
  digestHref?: string | null;
  refreshing: boolean;
  onRefresh?: () => void;
  onDraftAll: () => void;
}) {
  const { summary } = model;
  const active = isOrderRunActive(run);
  const canDraft = Boolean(
    active && canWritePo && summary.stopCount > 0,
  );
  const prepared = timeLabel(run.generatedAt);
  const date = orderRunDateParts(run.runDate);
  return (
    <header className={styles.hero}>
      {backHref ? <BackLink href={backHref} /> : null}
      <div className={styles.heroTop}>
        <div className={styles.heroCopy}>
          <div className={styles.titleRow}>
            <RunDayTag runDate={run.runDate} />
            <h1 className={styles.title}>
              Order <span className={styles.titleRun}>run</span>
            </h1>
          </div>
          <p className={styles.deck}>
            The shelf has spoken. These are the suppliers to order from today
            — what has run out, what is running low, and how much to put back.
          </p>
          <div className={styles.heroMeta}>
            {date ? (
              <>
                <span>{date.label}</span>
                <span className={styles.metaDot} aria-hidden="true" />
              </>
            ) : null}
            <span>{run.branchName || branchName || "Current branch"}</span>
            {prepared ? (
              <>
                <span className={styles.metaDot} aria-hidden="true" />
                <span>run prepared {prepared} EAT</span>
              </>
            ) : null}
            {preview ? (
              <span className={styles.previewPill}>Preview data</span>
            ) : null}
          </div>
        </div>

        <div className={styles.heroAside}>
          {summary.totalStopCount > 0 ? (
            <div
              className={styles.progressBlock}
              aria-label={`${summary.draftedStopCount} of ${summary.totalStopCount} supplier orders drafted`}
            >
              <p className={styles.progressText}>
                <strong>{summary.draftedStopCount}</strong> of{" "}
                {summary.totalStopCount} orders drafted
              </p>
              <span className={styles.progressTicks} aria-hidden="true">
                {Array.from({ length: summary.totalStopCount }, (_, index) => (
                  <span
                    key={index}
                    className={cn(
                      styles.progressTick,
                      index < summary.draftedStopCount &&
                        styles.progressTickOn,
                    )}
                  />
                ))}
              </span>
            </div>
          ) : null}

          {summary.stopCount > 0 || summary.draftedStopCount > 0 ? (
            <DraftAllButton
              label={
                summary.stopCount > 0
                  ? `Draft all ${summary.stopCount} order${
                      summary.stopCount === 1 ? "" : "s"
                    }`
                  : "All orders drafted"
              }
              disabled={!canDraft}
              onClick={onDraftAll}
            />
          ) : null}

          <div className={styles.heroLinks}>
            {onRefresh ? (
              <button
                type="button"
                className={styles.ghostButton}
                onClick={onRefresh}
                disabled={refreshing}
              >
                <RefreshCw
                  size={12}
                  className={cn(refreshing && styles.spin)}
                  aria-hidden="true"
                />
                {refreshing ? "Reading…" : "Refresh"}
              </button>
            ) : null}
            {digestHref ? (
              <Link href={digestHref} className={styles.textLink}>
                Open tonight&apos;s list
                <ArrowUpRight size={12} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
          {!canWritePo ? (
            <p className={styles.readOnlyNote}>
              View only — purchasing write access is needed to generate
              supplier orders.
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function EmptyRun({
  branchName,
  canWritePo,
  generating,
  onGenerateRun,
  backHref,
}: {
  branchName: string | null | undefined;
  canWritePo: boolean;
  generating: boolean;
  onGenerateRun?: () => void;
  backHref?: string;
}) {
  return (
    <div className={styles.emptyShell}>
      {backHref ? <BackLink href={backHref} /> : null}
      <div className={styles.emptyHeader}>
        <div className={styles.titleRow}>
          <RunDayTag runDate={orderRunTodayIso()} />
          <h1 className={styles.title}>
            Order <span className={styles.titleRun}>run</span>
          </h1>
        </div>
        <p className={styles.deck}>
          {branchName ? `${branchName} has no order run today.` : "This branch has no order run today."}{" "}
          When the shelf runs short, build today&apos;s list and turn it into
          draft supplier orders.
        </p>
      </div>

      <section className={styles.emptyRun} aria-labelledby="empty-run-title">
        <div className={styles.emptyMark} aria-hidden="true">
          <span className={styles.emptyMarkLeg} />
          <span className={styles.emptyMarkShelf} />
          <span className={styles.emptyMarkShelf} />
          <span className={styles.emptyMarkShelf} />
        </div>
        <div className={styles.emptyRunCopy}>
          <h2 id="empty-run-title" className={styles.emptyRunTitle}>
            No run for today.
          </h2>
          <p>
            A run lists what is out or running low, grouped by supplier, with a
            suggested quantity for each line. Nothing is sent when you build
            it.
          </p>
          {canWritePo && onGenerateRun ? (
            <div className={styles.emptyRunActions}>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={onGenerateRun}
                disabled={generating}
              >
                {generating ? (
                  <Loader2 size={15} className={styles.spin} aria-hidden="true" />
                ) : (
                  <ClipboardList size={15} aria-hidden="true" />
                )}
                {generating ? "Building the run…" : "Build today's run"}
                {generating ? null : (
                  <ArrowRight
                    size={15}
                    className={styles.primaryArrow}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          ) : (
            <p className={styles.emptyRunNote}>
              An owner or buyer can build today&apos;s run. The list is
              normally prepared overnight.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export type OrderRunBoardProps = {
  run: RestockRunRecord | null;
  canWritePo: boolean;
  preview?: boolean;
  branchName?: string | null;
  backHref?: string;
  digestHref?: string | null;
  refreshing?: boolean;
  generating?: boolean;
  onRefresh?: () => void;
  onGenerateRun?: () => void;
  onAccept: (lineIds: string[]) => Promise<RestockAcceptResponse>;
  recentOrders?: RestockCreatedPoRecord[];
};

/**
 * The supplier-shaped order run.
 *
 * The page behind this component merely reads the run and exposes the two API
 * calls. The board owns the review sheet: it never asks for a quantity edit
 * here, but it shows every suggested line and clearly says that generating
 * creates drafts — not sent orders. Each supplier gets its own action; "Draft
 * all" is the same operation applied to every pending stop.
 */
export function OrderRunBoard({
  run,
  canWritePo,
  preview = false,
  branchName,
  backHref,
  digestHref,
  refreshing = false,
  generating = false,
  onRefresh,
  onGenerateRun,
  onAccept,
  recentOrders = [],
}: OrderRunBoardProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<OrderRunSort>("urgent");
  const [view, setView] = useState<"order" | "drafted">("order");
  const [confirm, setConfirm] = useState<"all" | string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [success, setSuccess] = useState<RestockAcceptResponse | null>(null);

  const model = useMemo(
    () => buildOrderRunModel(run?.suggestions ?? []),
    [run?.suggestions],
  );
  const visibleStops = useVisibleStops(model.stops, query, sort);

  useEffect(() => {
    setConfirm(null);
    setQuery("");
    setSort("urgent");
    setView("order");
    setSuccess(null);
    setDialogError("");
  }, [run?.id]);

  if (!run) {
    return (
      <div className={cn(styles.theme, styles.root)}>
        <EmptyRun
          branchName={branchName}
          canWritePo={canWritePo}
          generating={generating}
          onGenerateRun={onGenerateRun}
          backHref={backHref}
        />
      </div>
    );
  }

  const active = isOrderRunActive(run);
  const canAct = Boolean(active && canWritePo);
  const isEmpty = model.stops.length === 0;
  const showingDrafted = view === "drafted";

  const confirmAll = confirm === "all";
  const confirmStop =
    typeof confirm === "string" && confirm !== "all"
      ? model.stops.find((stop) => stop.key === confirm) ?? null
      : null;
  const dialogStops = confirmAll
    ? model.stops
    : confirmStop
      ? [confirmStop]
      : [];
  const dialogLineIds = dialogStops.flatMap((stop) =>
    stop.pending.map((line) => line.id),
  );
  const dialogUnits = dialogStops.reduce((sum, stop) => sum + stop.pendingUnits, 0);
  const dialogEstimate = dialogStops.reduce(
    (sum, stop) => sum + stop.estimatedTotal,
    0,
  );
  const dialogMissingCost = dialogStops.reduce(
    (sum, stop) => sum + stop.missingCostCount,
    0,
  );
  const dialogOpen = confirm !== null && dialogStops.length > 0;

  const openConfirm = (target: "all" | string) => {
    setDialogError("");
    setConfirm(target);
  };

  const handleConfirm = async () => {
    if (submitting || dialogLineIds.length === 0) return;
    setSubmitting(true);
    setDialogError("");
    try {
      const response = await onAccept(dialogLineIds);
      setConfirm(null);
      setSuccess(response);
    } catch (cause) {
      setDialogError(
        cause instanceof Error
          ? cause.message
          : "Could not generate those orders. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const currency = run.currency || "KES";
  const currencyOfDialog = moneyLabel(dialogEstimate, currency);
  const dialogTitle = confirmAll
    ? `Draft ${dialogStops.length} supplier order${dialogStops.length === 1 ? "" : "s"}?`
    : confirmStop
      ? `Draft the order for ${confirmStop.supplierName}?`
      : "";
  const successOrders = success?.purchaseOrders ?? [];
  const successSkipped = success?.skippedLines ?? [];
  const orderListHref =
    !preview && successOrders.length === 1
      ? `${APP_ROUTES.order}?po=${encodeURIComponent(
          successOrders[0].purchaseOrderId,
        )}`
      : APP_ROUTES.order;

  return (
    <div className={cn(styles.theme, styles.root)}>
      <RunHero
        run={run}
        model={model}
        branchName={branchName}
        preview={preview}
        canWritePo={canWritePo}
        backHref={backHref}
        digestHref={digestHref}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onDraftAll={() => openConfirm("all")}
      />

      {!active && model.stops.length > 0 ? (
        <div className={styles.inactiveNotice} role="status">
          <span>
            This run is {run.status === "expired" ? "expired" : "closed"}.
            {onGenerateRun && canWritePo
              ? " Build today's run to act on what is left."
              : ""}
          </span>
          {onGenerateRun && canWritePo ? (
            <button
              type="button"
              className={styles.noticeButton}
              onClick={onGenerateRun}
              disabled={generating}
            >
              {generating ? "Building…" : "Build today's run"}
            </button>
          ) : null}
        </div>
      ) : null}

      {!showingDrafted && model.stops.length > 0 ? (
        <RunStats run={run} model={model} />
      ) : null}

      {success ? (
        <div
          className={cn(
            styles.successBanner,
            successOrders.length === 0 && styles.successBannerWarning,
          )}
          role="status"
          aria-live="polite"
        >
          <span className={styles.successIcon} aria-hidden="true">
            {successOrders.length > 0 ? (
              <CheckCircle2 size={18} />
            ) : (
              <PackageOpen size={18} />
            )}
          </span>
          <div className={styles.successCopy}>
            <strong>
              {successOrders.length > 0
                ? `${successOrders.length} draft order${
                    successOrders.length === 1 ? "" : "s"
                  } generated.`
                : "Nothing was drafted from that pass."}
            </strong>
            <span>
              {successOrders.length > 0 ? (
                <>
                  {successOrders.map((order) => order.poNumber).join(" · ")}.{" "}
                  Nothing has been sent to a supplier yet.
                </>
              ) : (
                "The lines below explain what the server skipped."
              )}
            </span>
            {successSkipped.length > 0 ? (
              <ul className={styles.skippedList}>
                {successSkipped.slice(0, 4).map((line) => (
                  <li key={line.suggestionId}>
                    <strong>{line.itemName || "Line"}:</strong> {line.reason}
                  </li>
                ))}
                {successSkipped.length > 4 ? (
                  <li>and {successSkipped.length - 4} more skipped lines.</li>
                ) : null}
              </ul>
            ) : null}
          </div>
          {successOrders.length > 0 && !preview ? (
            <Link href={orderListHref} className={styles.successLink}>
              Open purchase order{successOrders.length === 1 ? "" : "s"}
              <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      ) : null}

      <section
        className={styles.stopsSection}
        aria-labelledby="order-stops-title"
      >
        <div className={styles.sectionTop}>
          <div>
            <h2 id="order-stops-title" className={styles.sectionTitle}>
              {showingDrafted ? "Drafted today" : "Today's stops"}
            </h2>
            <p className={styles.sectionDeck}>
              {showingDrafted
                ? "Orders waiting for review — nothing has been sent to a supplier yet."
                : isEmpty
                  ? model.drafted.length > 0
                    ? "Every stop on this run now has a draft purchase order."
                    : "Nothing on this run needs a supplier order."
                  : "Start at the emptiest shelf. Each stop becomes one draft purchase order."}
            </p>
          </div>
        </div>

        <div className={styles.viewBar}>
          <div
            className={styles.viewTabs}
            role="group"
            aria-label="Filter the order run"
          >
            <button
              type="button"
              className={styles.viewTab}
              aria-pressed={view === "order"}
              onClick={() => setView("order")}
            >
              To order
              <span className={styles.viewTabCount}>
                {model.summary.stopCount}
              </span>
            </button>
            <button
              type="button"
              className={styles.viewTab}
              aria-pressed={view === "drafted"}
              onClick={() => setView("drafted")}
            >
              Drafted
              <span className={styles.viewTabCount}>
                {model.drafted.length}
              </span>
            </button>
          </div>
          {!showingDrafted && model.stops.length > 0 ? (
            <div className={styles.tools}>
              <label className={styles.searchBox}>
                <span className={styles.srOnly}>Find a supplier or item</span>
                <Search className={styles.searchIcon} aria-hidden="true" />
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder="Supplier or item"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label>
                <span className={styles.srOnly}>Order the stops by</span>
                <select
                  className={styles.sortSelect}
                  value={sort}
                  onChange={(event) =>
                    setSort(event.target.value as OrderRunSort)
                  }
                  aria-label="Order the stops by"
                >
                  {(Object.keys(SORT_LABELS) as OrderRunSort[]).map((key) => (
                    <option key={key} value={key}>
                      {SORT_LABELS[key]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
        </div>

        {showingDrafted ? (
          model.drafted.length > 0 ? (
            <div className={styles.draftedGrid}>
              {model.drafted.map((stop, index) => (
                <DraftedCard
                  key={stop.key}
                  stop={stop}
                  index={index}
                  recentOrders={recentOrders}
                  preview={preview}
                />
              ))}
            </div>
          ) : (
            <div className={styles.noMatch}>
              <p>No orders have been drafted on this run yet.</p>
              <button
                type="button"
                className={styles.resetButton}
                onClick={() => setView("order")}
              >
                See what to order
              </button>
            </div>
          )
        ) : isEmpty ? (
          <div className={styles.allDone}>
            <span className={styles.allDoneMark} aria-hidden="true">
              <Check size={20} />
            </span>
            <div>
              <h3 className={styles.allDoneTitle}>
                {model.drafted.length > 0
                  ? "The round is done."
                  : "Nothing left to order on this run."}
              </h3>
              <p className={styles.allDoneCopy}>
                {model.drafted.length > 0
                  ? `All ${model.drafted.length} supplier order${
                      model.drafted.length === 1 ? " is" : "s are"
                    } drafted and waiting for review. Nothing has gone to a supplier yet.`
                  : "Every line on this run has been handled."}
                {preview
                  ? " This is the end state of the sample run."
                  : ""}
              </p>
              <div className={styles.allDoneActions}>
                {model.drafted.length > 0 ? (
                  <button
                    type="button"
                    className={styles.resetButton}
                    onClick={() => setView("drafted")}
                  >
                    View {model.drafted.length} drafted order
                    {model.drafted.length === 1 ? "" : "s"}
                    <ArrowRight size={12} aria-hidden="true" />
                  </button>
                ) : null}
                {model.drafted.length > 0 &&
                model.drafted.some(
                  (stop) => stop.purchaseOrderIds.length > 0,
                ) &&
                !preview ? (
                  <Link href={APP_ROUTES.order} className={styles.textLink}>
                    Open purchase orders
                    <ArrowUpRight size={12} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        ) : visibleStops.length === 0 ? (
          <div className={styles.noMatch}>
            <p>
              No stop matches <strong>“{query.trim()}”</strong>.
            </p>
            <button
              type="button"
              className={styles.resetButton}
              onClick={() => setQuery("")}
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className={styles.stopGrid}>
            {visibleStops.map((stop, index) => (
              <StopCard
                key={stop.key}
                stop={stop}
                index={index}
                currency={currency}
                canAct={canAct}
                onReview={() => openConfirm(stop.key)}
              />
            ))}
          </div>
        )}
      </section>

      {model.summary.padPendingCount > 0 ? (
        <aside className={styles.padNote}>
          <div>
            <strong>
              {model.summary.padPendingCount} line
              {model.summary.padPendingCount === 1 ? "" : "s"} still{" "}
              {model.summary.padPendingCount === 1 ? "needs" : "need"} a supplier.
            </strong>
            <span>
              {" "}
              They are waiting on the order pad side of tonight&apos;s list.
            </span>
          </div>
          {digestHref ? (
            <Link href={digestHref} className={styles.padLink}>
              Take them to the full list
              <ArrowUpRight size={12} aria-hidden="true" />
            </Link>
          ) : (
            <span className={styles.padPreview}>Preview note</span>
          )}
        </aside>
      ) : null}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (submitting) return;
          if (!open) setConfirm(null);
          if (open) setDialogError("");
        }}
      >
        <DialogContent
          className={cn(styles.theme, styles.dispatchDialog, "max-w-[38rem]")}
        >
          <DialogHeader>
            <span className={styles.dialogKicker}>Dispatch review</span>
            <DialogTitle className={styles.dispatchTitle}>
              {dialogTitle}
            </DialogTitle>
            <DialogDescription className={styles.dispatchDesc}>
              {dialogStops.length === 1
                ? "This creates a draft purchase order from the suggested quantities."
                : "This creates draft purchase orders from the suggested quantities."}{" "}
              Nothing is sent to the supplier yet.
            </DialogDescription>
          </DialogHeader>

          <div className={styles.dispatchSummary}>
            <span>
              <strong>{quantityLabel(dialogLineIds.length)}</strong>{" "}
              line{dialogLineIds.length === 1 ? "" : "s"}
            </span>
            <span>
              <strong>{quantityLabel(dialogUnits)}</strong> units
            </span>
            <span>
              <strong>{currencyOfDialog}</strong> estimate
            </span>
          </div>

          {dialogMissingCost > 0 ? (
            <p className={styles.dispatchWarning}>
              {dialogMissingCost} line
              {dialogMissingCost === 1 ? " has" : "s have"} no recorded cost
              and may be skipped. You can add the cost on tonight&apos;s list.
            </p>
          ) : null}

          <div className={styles.dispatchList}>
            {dialogStops.map((stop) => (
              <section key={stop.key} className={styles.dispatchSupplier}>
                <div className={styles.dispatchSupplierHead}>
                  <strong>{stop.supplierName}</strong>
                  <span>
                    {quantityLabel(stop.pendingLineCount)} line
                    {stop.pendingLineCount === 1 ? "" : "s"} ·{" "}
                    {moneyLabel(stop.estimatedTotal, currency)}
                  </span>
                </div>
                {dialogStops.length === 1 ? (
                  <ul className={styles.dispatchLines}>
                    {stop.pending.map((line) => (
                      <li key={line.id} className={styles.dispatchLine}>
                        <div>
                          <strong>{line.itemName}</strong>
                          <span>
                            {lineKicker(line)} · {lineHint(line)}
                          </span>
                        </div>
                        <span className={styles.dispatchLineQty}>
                          {quantityLabel(orderRunOnHand(line))} on shelf →
                          order {quantityLabel(orderRunSuggestedQty(line))}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>

          {dialogError ? (
            <p className={styles.dispatchError} role="alert">
              {dialogError}
            </p>
          ) : null}

          <div className={styles.dispatchActions}>
            <button
              type="button"
              className={styles.dispatchCancel}
              onClick={() => setConfirm(null)}
              disabled={submitting}
            >
              Keep looking
            </button>
            <button
              type="button"
              className={styles.dispatchConfirm}
              onClick={() => void handleConfirm()}
              disabled={submitting || dialogLineIds.length === 0}
              title={
                !canAct
                  ? "You need purchasing write access and an active run to generate orders."
                  : undefined
              }
            >
              {submitting ? (
                <Loader2 size={15} className={styles.spin} aria-hidden="true" />
              ) : (
                <ClipboardList size={15} aria-hidden="true" />
              )}
              {submitting
                ? "Generating…"
                : !canAct
                  ? "View only — ask a buyer"
                  : dialogStops.length === 1
                    ? "Generate draft order"
                    : `Generate ${dialogStops.length} draft orders`}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
