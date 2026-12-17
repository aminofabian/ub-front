"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleAlert,
  Download,
  FileText,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Settings2,
} from "lucide-react";

import { APP_ROUTES } from "@/lib/config";
import {
  orderRunDateParts,
  orderRunLineEstimate,
  orderRunNumber,
  orderRunReasonLabel,
  orderRunSuggestedQty,
  orderRunUrgency,
  sortOrderRunStops,
  filterOrderRunStops,
  type OrderRunStop,
} from "@/lib/order-run";
import {
  buildRestockBriefModel,
  restockBriefPercent,
  restockBriefShare,
  type RestockBriefModel,
  type RestockBriefSort,
} from "@/lib/restock-brief";
import type { RestockSuggestionRecord } from "@/lib/api";
import type { RestockRunRecord } from "@/lib/api";
import { cn } from "@/lib/utils";

import styles from "./restock-brief.module.css";

export type RestockDailyState =
  | { kind: "loading" }
  | { kind: "on"; phoneMasked?: string | null }
  | { kind: "off"; phoneMasked?: string | null }
  | { kind: "unavailable" };

type SortOption = { value: RestockBriefSort; label: string };

const SORT_OPTIONS: SortOption[] = [
  { value: "value", label: "Largest amount first" },
  { value: "urgent", label: "Most urgent first" },
  { value: "name", label: "Supplier A–Z" },
];

function quantityLabel(value: number | string | null | undefined): string {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  return Math.max(0, n).toLocaleString("en-KE", { maximumFractionDigits: 2 });
}

function moneyLabel(
  value: number | string | null | undefined,
  currency: string,
): string {
  if (value == null || value === "") return "Ask";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "Ask";
  return `${currency} ${Math.max(0, n).toLocaleString("en-KE", {
    maximumFractionDigits: 2,
  })}`;
}

function wholeMoneyLabel(value: number, currency: string): string {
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

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function supplierShareLabel(stop: OrderRunStop, total: number): string {
  if (stop.estimatedTotal <= 0 && stop.missingCostCount > 0) return "not priced";
  const pct = restockBriefPercent(
    restockBriefShare(stop.estimatedTotal, total),
  );
  return stop.missingCostCount > 0 ? `≥${pct}` : pct;
}

function lineName(line: RestockSuggestionRecord): string {
  const name = line.itemName?.trim() || "Unnamed product";
  const variant = line.variantName?.trim();
  if (!variant || name.toLowerCase().includes(variant.toLowerCase())) return name;
  return `${name} · ${variant}`;
}

function linePlace(line: RestockSuggestionRecord): string[] {
  return [
    line.itemTypeName?.trim() || "",
    line.aisleCode?.trim()
      ? `Aisle ${line.aisleCode.trim()}`
      : line.aisleName?.trim() || "",
  ].filter(Boolean);
}

function Masthead({
  run,
  branchName,
  refreshing,
  onRefresh,
  preview,
}: {
  run: RestockRunRecord;
  branchName?: string | null;
  refreshing: boolean;
  onRefresh?: () => void;
  preview: boolean;
}) {
  const parts = orderRunDateParts(run.runDate);
  const builtAt = timeLabel(run.generatedAt);
  return (
    <header className={styles.masthead}>
      <div className={styles.mastheadCopy}>
        <h1 className={styles.title}>
          Restock <em className={styles.titleAccent}>brief</em>
        </h1>
        <p className={styles.deck}>
          What the shelf needs, priced supplier by supplier. One PDF carries
          the whole list to WhatsApp every day.
        </p>
        <p className={styles.mastheadMeta}>
          <span>{branchName || run.branchName}</span>
          <span className={styles.metaDot} aria-hidden="true" />
          <time dateTime={run.runDate}>{parts?.label ?? run.runDate}</time>
          {builtAt ? (
            <>
              <span className={styles.metaDot} aria-hidden="true" />
              <span>built {builtAt}</span>
            </>
          ) : null}
          {preview ? <span className={styles.previewTag}>Preview data</span> : null}
        </p>
      </div>
      <div className={styles.mastheadActions}>
        <button
          type="button"
          className={styles.quietButton}
          onClick={onRefresh}
          disabled={!onRefresh || refreshing}
          aria-label="Refresh today's restock brief"
        >
          <RefreshCw
            className={cn("size-3.5", refreshing && styles.spin)}
            aria-hidden="true"
          />
          <span>{refreshing ? "Reading…" : "Refresh"}</span>
        </button>
        <Link href={APP_ROUTES.inventoryOrderRun} className={styles.primaryLink}>
          <span>Order run</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}

function CostOverview({
  run,
  model,
  daily,
  downloading,
  onDownload,
  dateLabel,
}: {
  run: RestockRunRecord;
  model: RestockBriefModel;
  daily: RestockDailyState;
  downloading: boolean;
  onDownload?: () => void;
  dateLabel: string;
}) {
  const currency = run.currency?.trim() || "KES";
  const summary = model.summary;
  const totalHeadingId = useId();
  const slipTitleId = useId();
  const isAsk = summary.estimatedTotal === 0 && summary.missingCostCount > 0;
  const totalValue = isAsk
    ? null
    : wholeMoneyLabel(summary.estimatedTotal, currency);

  return (
    <section className={styles.overview} aria-labelledby={totalHeadingId}>
      <div className={styles.overviewMain}>
        <p className={styles.overline} id={totalHeadingId}>
          Amount needed
        </p>
        <p className={styles.totalFigure} aria-label={totalValue ?? "Ask for prices"}>
          {isAsk ? (
            <span className={styles.askFigure}>Ask</span>
          ) : (
            <>
              <span className={styles.totalCurrency}>{currency}</span>
              <span>
                {Math.max(0, Math.round(summary.estimatedTotal)).toLocaleString(
                  "en-KE",
                )}
              </span>
            </>
          )}
        </p>
        <p className={styles.totalNote}>
          Estimated at the last recorded unit cost.
          {summary.missingCostCount > 0 ? (
            <span className={styles.missingText}>
              {" "}
              {plural(summary.missingCostCount, "line")} still to price.
            </span>
          ) : null}
        </p>

        {summary.acceptedLineCount > 0 ? (
          <p className={styles.acceptedNote}>
            <Check className="size-3.5" aria-hidden="true" />
            <span>
              {plural(summary.acceptedLineCount, "line")} already drafted.
              This is what is still left to buy.
            </span>
          </p>
        ) : null}

        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Suppliers</dt>
            <dd>{quantityLabel(summary.supplierCount)}</dd>
            <span>with stock to send</span>
          </div>
          <div className={styles.fact}>
            <dt>Lines</dt>
            <dd>{quantityLabel(summary.pendingLineCount)}</dd>
            <span>
              {summary.emptyCount} out · {summary.lowCount} running low
            </span>
          </div>
          <div className={styles.fact}>
            <dt>Units</dt>
            <dd>{quantityLabel(summary.pendingUnits)}</dd>
            <span>from suggested quantities</span>
          </div>
        </dl>

        {summary.unassignedLineCount > 0 ? (
          <p className={styles.unassignedHint}>
            <CircleAlert className="size-3.5" aria-hidden="true" />
            <span>
              Includes {plural(summary.unassignedLineCount, "line")} with no
              supplier yet.
              {summary.unassignedEstimatedTotal > 0
                ? ` ${moneyLabel(summary.unassignedEstimatedTotal, currency)} of that is priced.`
                : ""}
            </span>
          </p>
        ) : null}
      </div>

      <DailySlip
        titleId={slipTitleId}
        state={daily}
        dateLabel={dateLabel}
        downloading={downloading}
        onDownload={onDownload}
      />
    </section>
  );
}

function DailySlip({
  titleId,
  state,
  dateLabel,
  downloading,
  onDownload,
}: {
  titleId: string;
  state: RestockDailyState;
  dateLabel: string;
  downloading: boolean;
  onDownload?: () => void;
}) {
  const status =
    state.kind === "on"
      ? "Daily PDF is on"
      : state.kind === "off"
        ? "Daily PDF is off"
        : state.kind === "loading"
          ? "Checking delivery…"
          : "Delivered through WhatsApp alerts";
  return (
    <aside className={styles.dailySlip} aria-labelledby={titleId}>
      <div className={styles.slipHeader}>
        <span className={styles.slipIcon} aria-hidden="true">
          <MessageCircle className="size-4" />
        </span>
        <div>
          <p className={styles.slipKicker}>One link a day</p>
          <h2 className={styles.slipTitle} id={titleId}>
            The list, in your WhatsApp.
          </h2>
        </div>
      </div>

      <div className={styles.bubble} aria-hidden="true">
        <span className={styles.bubbleApp}>WhatsApp</span>
        <span className={styles.bubbleTitle}>Restock PDF · {dateLabel}</span>
        <span className={styles.bubbleLink}>
          <FileText className="size-3.5" />
          Open the PDF
        </span>
        <span className={styles.bubbleTail} />
      </div>

      <div className={styles.slipStatus} aria-live="polite">
        {state.kind === "loading" ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : state.kind === "on" ? (
          <span className={styles.onDot} aria-hidden="true" />
        ) : state.kind === "off" ? (
          <span className={styles.offDot} aria-hidden="true" />
        ) : (
          <SpanGlyph />
        )}
        <span>
          {status}
          {state.kind === "on" && state.phoneMasked
            ? ` · ${state.phoneMasked}`
            : ""}
        </span>
      </div>
      <p className={styles.slipCopy}>
        {state.kind === "on"
          ? "The next list arrives as one link to a supplier-sorted PDF. No pasted list."
          : state.kind === "off"
            ? "Turn it on in WhatsApp alerts to get the daily link."
            : "A supplier-sorted PDF — never a pasted wall of stock."}
      </p>

      <div className={styles.slipActions}>
        <button
          type="button"
          className={styles.downloadButton}
          onClick={onDownload}
          disabled={!onDownload || downloading}
        >
          {downloading ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="size-3.5" aria-hidden="true" />
          )}
          <span>{downloading ? "Building PDF…" : "Download today's PDF"}</span>
        </button>
        <Link
          href={`${APP_ROUTES.businessConfiguration}#settings-whatsapp-alerts`}
          className={styles.settingsLink}
        >
          <Settings2 className="size-3" aria-hidden="true" />
          WhatsApp settings
        </Link>
      </div>
    </aside>
  );
}

function SpanGlyph() {
  return <span className={styles.infoGlyph} aria-hidden="true">i</span>;
}

function SupplierButton({
  stop,
  index,
  selected,
  total,
  currency,
  onSelect,
  sheetId,
}: {
  stop: OrderRunStop;
  index: number;
  selected: boolean;
  total: number;
  currency: string;
  onSelect: () => void;
  sheetId: string;
}) {
  const share = restockBriefShare(stop.estimatedTotal, total);
  const shareText = supplierShareLabel(stop, total);
  return (
    <button
      type="button"
      className={cn(styles.supplierButton, selected && styles.supplierButtonOn)}
      aria-pressed={selected}
      aria-controls={sheetId}
      onClick={onSelect}
    >
      <span className={styles.supplierMain}>
        <span className={styles.supplierTop}>
          <span className={styles.supplierNo}>
            {String(index + 1).padStart(2, "0")}
          </span>
          <span className={styles.supplierName}>{stop.supplierName}</span>
          <span className={styles.supplierAmount}>
            {moneyLabel(stop.estimatedTotal, currency)}
          </span>
        </span>
        <span className={styles.supplierSub}>
          <span>
            {plural(stop.pendingLineCount, "line")} ·{" "}
            {quantityLabel(stop.pendingUnits)} units
          </span>
          <span>{shareText}</span>
        </span>
        <span className={styles.shareTrack} aria-hidden="true">
          <span style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
        </span>
      </span>
      <ChevronRight className={styles.supplierChevron} aria-hidden="true" />
    </button>
  );
}

function LineCost({ line, currency }: { line: RestockSuggestionRecord; currency: string }) {
  const qty = orderRunSuggestedQty(line);
  const unitCost = orderRunNumber(line.unitCost);
  const lineTotal = orderRunLineEstimate(line);
  const ask = unitCost == null || lineTotal == null;
  return (
    <div className={styles.lineCost}>
      <span className={styles.lineArithmetic}>
        <span>{quantityLabel(qty)}</span>
        <span className={styles.times} aria-hidden="true">
          ×
        </span>
        <span className={!ask ? undefined : styles.askText}>
          {moneyLabel(unitCost, currency)}
        </span>
        <span className={styles.times} aria-hidden="true">
          =
        </span>
      </span>
      <strong className={cn(styles.lineAmount, ask && styles.askText)}>
        {moneyLabel(lineTotal, currency)}
      </strong>
    </div>
  );
}

function RestockLine({
  line,
  currency,
}: {
  line: RestockSuggestionRecord;
  currency: string;
}) {
  const empty = orderRunUrgency(line) === "empty";
  const why = empty ? "Out now" : orderRunReasonLabel(line);
  const places = linePlace(line);
  const sku = line.itemSku?.trim();
  return (
    <li className={styles.line}>
      <div className={styles.lineCopy}>
        <p className={styles.lineName}>{lineName(line)}</p>
        <p className={styles.lineMeta}>
          <span className={empty ? styles.statusEmpty : styles.statusLow}>
            {why}
          </span>
          {places.map((place) => (
            <span key={place}>{place}</span>
          ))}
          {sku ? <span className={styles.lineSku}>{sku}</span> : null}
        </p>
        {line.evidence ? (
          <p className={styles.lineEvidence}>{line.evidence}</p>
        ) : null}
      </div>
      <LineCost line={line} currency={currency} />
    </li>
  );
}

function SupplierSheet({
  stop,
  index,
  count,
  total,
  currency,
  runId,
  sheetId,
  titleId,
}: {
  stop: OrderRunStop;
  index: number;
  count: number;
  total: number;
  currency: string;
  runId: string;
  sheetId: string;
  titleId: string;
}) {
  const shareText = supplierShareLabel(stop, total);
  const lead =
    stop.leadTimeDays == null
      ? ""
      : stop.leadTimeDays === 0
        ? "leads same day"
        : `leads in ${stop.leadTimeDays} day${stop.leadTimeDays === 1 ? "" : "s"}`;
  const meta = [
    plural(stop.pendingLineCount, "line"),
    `${quantityLabel(stop.pendingUnits)} units`,
    lead,
  ].filter(Boolean);

  return (
    <article
      className={styles.sheet}
      id={sheetId}
      aria-labelledby={titleId}
    >
      <header className={styles.sheetHead}>
        <div className={styles.sheetHeading}>
          <p className={styles.sheetNo}>
            Supplier {String(index + 1).padStart(2, "0")} /{" "}
            {String(count).padStart(2, "0")}
          </p>
          <h3 className={styles.sheetName} id={titleId}>
            {stop.supplierName}
          </h3>
          <p className={styles.sheetMeta}>{meta.join(" · ")}</p>
        </div>
        <div className={styles.sheetAmount}>
          <span>Amount needed</span>
          <strong>{moneyLabel(stop.estimatedTotal, currency)}</strong>
          <span>
            {shareText === "not priced"
              ? "price still to confirm"
              : `${shareText} of the priced total`}
          </span>
        </div>
      </header>

      {stop.missingCostCount > 0 ? (
        <p className={styles.askNote}>
          <CircleAlert className="size-3.5" aria-hidden="true" />
          <span>
            {plural(stop.missingCostCount, "line")} has no recorded unit cost.
            {stop.missingCostCount === 1 ? " It is" : " They are"} left out of
            this supplier total until priced.
          </span>
        </p>
      ) : null}

      <ul className={styles.lineList}>
        {stop.pending.map((line) => (
          <RestockLine key={line.id} line={line} currency={currency} />
        ))}
      </ul>

      <footer className={styles.sheetFoot}>
        <span>Prices use the last recorded unit cost.</span>
        <Link
          href={`/inventory/restock-digest/${encodeURIComponent(runId)}`}
          className={styles.textLink}
        >
          Open full list
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Link>
      </footer>
    </article>
  );
}

function SupplierLedger({
  run,
  model,
  visibleStops,
  activeStop,
  setActiveKey,
  query,
  setQuery,
  sort,
  setSort,
}: {
  run: RestockRunRecord;
  model: RestockBriefModel;
  visibleStops: OrderRunStop[];
  activeStop: OrderRunStop | null;
  setActiveKey: (key: string) => void;
  query: string;
  setQuery: (value: string) => void;
  sort: RestockBriefSort;
  setSort: (value: RestockBriefSort) => void;
}) {
  const currency = run.currency?.trim() || "KES";
  const headingId = useId();
  const sheetId = useId();
  const sheetTitleId = useId();
  const total = model.summary.estimatedTotal;
  const activeIndex = activeStop
    ? visibleStops.findIndex((stop) => stop.key === activeStop.key)
    : -1;

  function selectSupplier(key: string) {
    setActiveKey(key);
    if (
      typeof window === "undefined" ||
      !window.matchMedia("(max-width: 820px)").matches
    ) {
      return;
    }
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.requestAnimationFrame(() => {
      document.getElementById(sheetId)?.scrollIntoView({
        block: "start",
        behavior: reduced ? "auto" : "smooth",
      });
    });
  }

  return (
    <section className={styles.ledger} aria-labelledby={headingId}>
      <header className={styles.sectionHead}>
        <div>
          <h2 className={styles.sectionTitle} id={headingId}>
            What each supplier gets
          </h2>
          <p className={styles.sectionDeck}>
            The amount is the bottom line. Open a supplier for its product-by-product
            maths.
          </p>
        </div>
        <div className={styles.ledgerTools}>
          <label className={styles.searchField}>
            <Search className="size-3.5" aria-hidden="true" />
            <span className={styles.srOnly}>
              Search suppliers or products
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Supplier or product"
            />
          </label>
          <label className={styles.sortField}>
            <span className={styles.srOnly}>Sort suppliers</span>
            <select
              value={sort}
              onChange={(event) =>
                setSort(event.target.value as RestockBriefSort)
              }
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {visibleStops.length === 0 ? (
        <div className={styles.noMatch}>
          <p>
            No supplier or product matches{" "}
            <strong>“{query.trim()}”</strong>.
          </p>
          <button
            type="button"
            className={styles.textLink}
            onClick={() => setQuery("")}
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className={styles.ledgerGrid}>
          <nav className={styles.supplierIndex} aria-label="Supplier amounts">
            {visibleStops.map((stop, index) => (
              <SupplierButton
                key={stop.key}
                stop={stop}
                index={index}
                selected={stop.key === activeStop?.key}
                total={total}
                currency={currency}
                onSelect={() => selectSupplier(stop.key)}
                sheetId={sheetId}
              />
            ))}
            <p className={styles.shareNote}>
              Share is of the full estimated list.{" "}
              {model.summary.missingCostCount > 0
                ? "Lines without a cost are not included."
                : "Every line in the total is priced."}
            </p>
          </nav>
          {activeStop ? (
            <SupplierSheet
              stop={activeStop}
              index={Math.max(0, activeIndex)}
              count={visibleStops.length}
              total={total}
              currency={currency}
              runId={run.id}
              sheetId={sheetId}
              titleId={sheetTitleId}
            />
          ) : null}
        </div>
      )}
    </section>
  );
}

function UnassignedBlock({
  model,
  runId,
  currency,
}: {
  model: RestockBriefModel;
  runId: string;
  currency: string;
}) {
  const summary = model.summary;
  if (summary.unassignedLineCount === 0) return null;
  const names = model.unassigned.slice(0, 3).map((line) => line.itemName);
  const more = summary.unassignedLineCount - names.length;
  const unpriced = model.unassigned.filter(
    (line) => orderRunNumber(line.unitCost) == null,
  ).length;
  const moneyLine =
    summary.unassignedEstimatedTotal > 0 && unpriced > 0
      ? ` ${moneyLabel(summary.unassignedEstimatedTotal, currency)} of that is priced and already inside the total above; ${plural(unpriced, "line")} still ${unpriced === 1 ? "needs" : "need"} a price.`
      : summary.unassignedEstimatedTotal > 0
        ? ` They carry ${moneyLabel(summary.unassignedEstimatedTotal, currency)} and are already inside the total above.`
        : unpriced > 0
          ? ` No price is recorded for ${unpriced === 1 ? "it" : "them"} yet, so the total above leaves ${unpriced === 1 ? "it" : "them"} unpriced.`
          : " They are already inside the total above.";
  return (
    <aside className={styles.unassigned} aria-labelledby="restock-unassigned-title">
      <div className={styles.unassignedMark} aria-hidden="true">
        <CircleAlert className="size-5" />
      </div>
      <div className={styles.unassignedCopy}>
        <p className={styles.unassignedKicker}>No supplier link</p>
        <h2 id="restock-unassigned-title">
          {plural(summary.unassignedLineCount, "line")} still{" "}
          {summary.unassignedLineCount === 1 ? "needs" : "need"} a supplier.
        </h2>
        <p>
          {names.join(" · ")}
          {more > 0 ? ` · +${more} more` : ""}.{moneyLine}
        </p>
      </div>
      <Link
        href={`/inventory/restock-digest/${encodeURIComponent(runId)}`}
        className={styles.textLink}
      >
        Take them to the full list
        <ArrowUpRight className="size-3.5" aria-hidden="true" />
      </Link>
    </aside>
  );
}

function DepartmentBreakdown({
  model,
  currency,
}: {
  model: RestockBriefModel;
  currency: string;
}) {
  const headingId = useId();
  if (model.departments.length === 0) return null;
  const top = model.departments.slice(0, 5);
  const hidden = model.departments.length - top.length;
  return (
    <section className={styles.departments} aria-labelledby={headingId}>
      <header className={styles.sectionHead}>
        <div>
          <h2 className={styles.sectionTitle} id={headingId}>
            The same money, by shelf
          </h2>
          <p className={styles.sectionDeck}>
            The biggest departments in today&apos;s restock total.
          </p>
        </div>
        {hidden > 0 ? (
          <span className={styles.departmentMore}>
            +{hidden} more in the full list
          </span>
        ) : null}
      </header>
      <ol className={styles.departmentList}>
        {top.map((department, index) => (
          <li key={department.key} className={styles.departmentRow}>
            <span className={styles.departmentNo}>
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className={styles.departmentName}>
              {department.name}
              <span>
                {plural(department.lineCount, "line")} ·{" "}
                {quantityLabel(department.units)} units
              </span>
            </span>
            <span className={styles.departmentBar} aria-hidden="true">
              <span
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(0, department.share * 100),
                  )}%`,
                }}
              />
            </span>
            <span className={styles.departmentAmount}>
              {moneyLabel(department.estimatedTotal, currency)}
              <span>{restockBriefPercent(department.share)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FinishedDay({
  run,
  model,
}: {
  run: RestockRunRecord;
  model: RestockBriefModel;
}) {
  const summary = model.summary;
  const currency = run.currency?.trim() || "KES";
  const empty = run.suggestions.length === 0;
  return (
    <section className={styles.finished} aria-labelledby="restock-finished-title">
      <span className={styles.finishedMark} aria-hidden="true">
        {empty ? <FileText className="size-5" /> : <Check className="size-5" />}
      </span>
      <div>
        <h2 id="restock-finished-title">
          {empty
            ? "Nothing to restock today."
            : summary.pendingLineCount === 0 && summary.acceptedLineCount > 0
              ? "Today's list is in draft orders."
              : "Nothing is waiting on today's list."}
        </h2>
        <p>
          {empty
            ? "Today's list came back empty — the shelf is covered. A new list is built at closing."
            : summary.acceptedLineCount > 0
              ? `${plural(summary.acceptedLineCount, "line")} · ${moneyLabel(
                  summary.acceptedTotal,
                  currency,
                )} are already drafted. Nothing is left to price.`
              : "Every line on this run has been dismissed or snoozed. A fresh list comes with the next run."}
        </p>
        <div className={styles.finishedActions}>
          <Link href={APP_ROUTES.inventoryOrderRun} className={styles.textLink}>
            Open the order run
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
          {run.suggestions.length > 0 ? (
            <Link
              href={`/inventory/restock-digest/${encodeURIComponent(run.id)}`}
              className={styles.textLink}
            >
              Review today&apos;s list
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function RestockBriefBoard({
  run,
  branchName,
  daily = { kind: "loading" },
  refreshing = false,
  downloading = false,
  preview = false,
  onRefresh,
  onDownload,
}: {
  run: RestockRunRecord;
  branchName?: string | null;
  daily?: RestockDailyState;
  refreshing?: boolean;
  downloading?: boolean;
  preview?: boolean;
  onRefresh?: () => void;
  onDownload?: () => void;
}) {
  const model = useMemo(
    () => buildRestockBriefModel(run.suggestions),
    [run.suggestions],
  );
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<RestockBriefSort>("value");
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const visibleStops = useMemo(
    () => sortOrderRunStops(filterOrderRunStops(model.stops, query), sort),
    [model.stops, query, sort],
  );
  const activeStop =
    visibleStops.find((stop) => stop.key === activeKey) ??
    visibleStops[0] ??
    null;

  useEffect(() => {
    setQuery("");
    setSort("value");
    setActiveKey(null);
  }, [run.id]);

  useEffect(() => {
    if (visibleStops.length === 0) {
      if (activeKey !== null) setActiveKey(null);
      return;
    }
    if (!visibleStops.some((stop) => stop.key === activeKey)) {
      setActiveKey(visibleStops[0].key);
    }
  }, [activeKey, visibleStops]);

  const dateParts = orderRunDateParts(run.runDate);
  const dateLabel = dateParts?.label ?? run.runDate;
  const currency = run.currency?.trim() || "KES";

  return (
    <div className={styles.root}>
      <Masthead
        run={run}
        branchName={branchName}
        refreshing={refreshing}
        onRefresh={onRefresh}
        preview={preview}
      />

      {model.summary.pendingLineCount === 0 ? (
        <FinishedDay run={run} model={model} />
      ) : (
        <>
          <CostOverview
            run={run}
            model={model}
            daily={daily}
            downloading={downloading}
            onDownload={onDownload}
            dateLabel={dateLabel}
          />
          <SupplierLedger
            run={run}
            model={model}
            visibleStops={visibleStops}
            activeStop={activeStop}
            setActiveKey={setActiveKey}
            query={query}
            setQuery={setQuery}
            sort={sort}
            setSort={setSort}
          />
          <UnassignedBlock model={model} runId={run.id} currency={currency} />
          <DepartmentBreakdown model={model} currency={currency} />
          <footer className={styles.footnotes}>
            <p>
              Estimates use the last recorded supplier cost. Prices can change
              before delivery — confirm with the supplier before you pay.
            </p>
            <p>
              Correcting a count, not buying?{" "}
              <Link
                href={APP_ROUTES.inventoryRestockCorrections}
                className={styles.inlineLink}
              >
                Open count corrections
              </Link>
              .{" "}
              <Link href={APP_ROUTES.inventoryStock} className={styles.inlineLink}>
                Stock levels
              </Link>
            </p>
          </footer>
        </>
      )}

      {preview ? (
        <p className={styles.previewFootnote}>
          Design preview · sample data · nothing is sent
        </p>
      ) : null}
    </div>
  );
}
