"use client";

import Link from "next/link";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpenText,
  ChevronRight,
  CircleDollarSign,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  BedDouble,
  MapPin,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  ScanLine,
  ShoppingCart,
  Store,
  Truck,
  Users,
  Wine,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard-provider";
import { useFeatureFlags } from "@/components/providers/tenant-provider";
import { ChoosePackageButton } from "@/components/billing/choose-package";
import { ActionItemsStrip } from "@/components/business-hub/action-items-strip";
import { BusinessHubEmptyState } from "@/components/business-hub/business-hub-empty-state";
import { BusinessHubSkeleton } from "@/components/business-hub/business-hub-skeleton";
import { BusinessPageLayout } from "@/components/business-hub/business-page-layout";
import { ShopOpenBoard } from "@/components/business-hub/shop-open-board";
import { CashierStageTabs } from "@/components/business-hub/cashier-stage-tabs";
import { CashierTillDrawer } from "@/components/business-hub/cashier-till-drawer";
import { type JumpInLink } from "@/components/business-hub/jump-in-grid";
import { FloorTapeDrawer } from "@/components/business-hub/floor-tape-drawer";
import { HubAllClear } from "@/components/business-hub/hub-all-clear";
import { type HubKpi } from "@/components/business-hub/hub-kpi";
import { HubLiveStatus } from "@/components/business-hub/hub-live-status";
import { HubMoneyHero } from "@/components/business-hub/hub-money-hero";
import { HubQuickActions } from "@/components/business-hub/hub-quick-actions";
import { HubSectionLabel } from "@/components/business-hub/hub-section-label";
import { ChromeSlot } from "@/components/shell/chrome-slot";
import { OpenWorkBoard } from "@/components/business-hub/open-work-board";
import { PeriodToggle } from "@/components/business-hub/period-toggle";
import { MarginLeaksDrawer } from "@/components/business-hub/margin-leaks-drawer";
import { ProfitPocketDrawer } from "@/components/business-hub/profit-pocket-drawer";
import { ReceiveMpesaSetupCard } from "@/components/business-hub/receive-mpesa-setup-card";
import { AirtimeFloatHubCard } from "@/components/business-hub/airtime-float-hub-card";
import { ManageTillsHubCard } from "@/components/business-hub/manage-tills-hub-card";
import {
  AddSuppliesCard,
  StartSupplySheet,
  findActiveSupplier,
  forgetSupplySupplier,
  rememberSupplySupplier,
  type RecentSupplier,
} from "@/components/business-hub/start-supply-sheet";
import { SetupProgressBanner } from "@/components/setup-progress/setup-progress-banner";
import { QuestionnaireResumeBanner } from "@/components/business-hub/questionnaire-resume-banner";
import { PharmacyHubNotice } from "@/components/business-hub/pharmacy-hub-notice";
import {
  getBusinessStoreTypes,
  isFoodLedBusiness,
  isFoodOnlyStoreTypes,
  isLodgingBusiness,
  isPharmacyBusiness,
  isTableServiceStoreTypes,
  isServiceBusiness,
  isServiceOnlyBusiness,
  isWholesaleOnlyBusiness,
  isSupplierBusiness,
} from "@/lib/business-store-type";
import { foodTillKind } from "@/lib/food-till";
import { ServiceFloorPanel } from "@/components/business-hub/service-floor-panel";
import { RecentTicksRail } from "@/components/business-hub/recent-ticks-rail";
import { CreditTabsRail } from "@/components/business-hub/credit-tabs-rail";
import { SupplyBillsRail } from "@/components/business-hub/supply-bills-rail";
import { WebOrdersRail } from "@/components/business-hub/web-orders-rail";
import {
  HubHistoryDrawer,
  type HubHistoryTarget,
} from "@/components/business-hub/hub-history-drawer";
import { StockHealthPanel } from "@/components/business-hub/stock-health-panel";
import { TopMoversPanel } from "@/components/business-hub/top-movers-panel";
import { MarkPaidDialog } from "@/components/credits/mark-paid-dialog";
import { useBusinessHubRealtime } from "@/hooks/use-business-hub-realtime";
import { playCashierChime } from "@/lib/cashier-chime";
import { hubAlertsFromBusiness } from "@/lib/hub-alert-settings";
import { APP_ROUTES, PLATFORM_DOMAIN } from "@/lib/config";
import { isButcherPosEnabled } from "@/lib/butcher-feature";
import {
  buildActionItems,
  expiringBatchCount,
  isHubSalesEmpty,
  payablesTotalOpen,
} from "@/lib/business-hub/build-action-items";
import {
  buildDailyRevenueSeries,
  type DailyRevenuePoint,
} from "@/lib/business-hub/build-daily-revenue-series";
import {
  fmtCount,
  fmtMoney,
  fmtPct,
  fmtTrendPct,
  toNum,
} from "@/lib/business-hub/formatters";
import {
  averageTicket,
  buildPulseHeadline,
  inclusiveDayCount,
  marginPct,
  paymentTenderTotals,
  shopClockHour,
  typicalRevenueThroughHour,
} from "@/lib/business-hub/pulse-insights";
import type { Period } from "@/lib/business-hub/types";
import { monthlyCommitmentForSchedule } from "@/lib/fixed-costs-utils";
import { cn } from "@/lib/utils";
import { HUB_ICON_BTN } from "@/lib/business-hub/constants";
import { hasPermission, Permission } from "@/lib/permissions";
import { IS_DESKTOP } from "@/lib/runtime";
import { canWriteSuppliers } from "@/lib/supplier-access";
import { toast } from "sonner";
import {
  completeOnboardingQuestionnaire,
  getOnboardingQuestionnaireState,
} from "@/lib/onboarding-questionnaire";
import {
  addDays,
  parseISODate,
  presetRange,
  previousPeriod,
  toISODate,
} from "@/lib/analytics-date-range";
import {
  fetchBatchDashboard,
  fetchDailyAuditReview,
  listSubmittedPaymentClaims,
  fetchExpenseSchedules,
  fetchDashboardOwnerSummary,
  fetchFinancePL,
  fetchFinancePulse,
  fetchInventoryExpiryPipeline,
  fetchInventoryValuation,
  fetchCatalogListStats,
  fetchCreditsActivitySummary,
  fetchOutstandingTabs,
  fetchPaymentsByMethod,
  fetchRecentSalesTape,
  fetchPathBSupplies,
  fetchSalesByHour,
  fetchSalesRegister,
  fetchShiftDrawouts,
  fetchShifts,
  fetchWebOrders,
  withSuppressedHttpErrorToasts,
  type BatchDashboardResponse,
  type CreditsActivitySummaryRecord,
  type DrawoutRecord,
  type FinancePulseResponse,
  type InventoryExpiryPipelineResponse,
  type InventoryValuationResponseRecord,
  type OutstandingTabRowRecord,
  type OwnerDashboardResponse,
  type PathBSupplyListRowRecord,
  type PaymentMethodBreakdownRow,
  type ProfitAndLossResponse,
  type RecentSaleTapeRow,
  type SalesRegisterResponse,
  type SupplierRecord,
  type WebOrderSummary,
} from "@/lib/api";
import { filterAndSortSupplyRows, summarizeSupplyRows } from "@/app/(dashboard)/supplies/_components/supplies-bill-filters";
import { NewSupplyDrawer } from "@/app/(dashboard)/supplies/_components/new-supply-drawer";
import { PaySupplyDrawer } from "@/app/(dashboard)/supplies/_components/pay-supply-drawer";
import { groupLinesIntoTransactions } from "@/lib/sale-transactions";
import {
  cashiersFromDrawouts,
  filterDrawoutsByCashiers,
  hubDrawoutsFromRecords,
  type HubDrawout,
} from "@/lib/business-hub/drawouts-for-hub";
import {
  cashiersFromTicks,
  filterTicksByCashiers,
  ticksFromTransactions,
  TICK_POOL_LIMIT,
  type RecentTick,
} from "@/lib/business-hub/ticks-from-transactions";

const SUPPLY_DISPLAY_LIMIT = 24;
const CREDIT_TABS_DISPLAY_LIMIT = 24;
const WEB_ORDERS_DISPLAY_LIMIT = 12;
/**
 * The tape keeps {@link TICK_POOL_LIMIT} sales, but recent-sales returns sale
 * *lines*. A few lines per sale is the norm, so this is a generous ceiling:
 * enough ticks without downloading a week of the ledger.
 */
const HUB_RECENT_SALE_ROW_LIMIT = TICK_POOL_LIMIT * 5;
/** Newest invoices are all the "today's bills" strip can show. */
const HUB_SUPPLY_ROW_LIMIT = 120;
/** Shortcuts shown on Today; the same list on every screen size. */
const HUB_SHORTCUT_LIMIT = 8;
/** Desktop hub refresh: online sales arrive through background sync, not live events. */
const DESKTOP_HUB_REFRESH_MS = 60_000;

function sortOutstandingTabs(
  rows: OutstandingTabRowRecord[],
): OutstandingTabRowRecord[] {
  return [...rows].sort((a, b) => toNum(b.balanceOwed) - toNum(a.balanceOwed));
}

function isOpenWebOrder(order: WebOrderSummary): boolean {
  const fulfillment = (order.fulfillmentStatus ?? "awaiting_confirmation")
    .trim()
    .toLowerCase();
  if (fulfillment === "completed") return false;
  const status = (order.status ?? "").trim().toLowerCase();
  if (status === "cancelled" || status === "failed") return false;
  return true;
}

export function BusinessHubWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const manageTillsInitiallyOpen =
    searchParams.get("manageTills") === "1" ||
    searchParams.get("manageTills") === "true";
  const openPocketFromQuery =
    searchParams.get("pocket") === "1" ||
    searchParams.get("pocket") === "true";
  const {
    me,
    business,
    branches,
    branchId,
    itemTypeId,
    headerScopeReady,
    canManageBusinessSettings,
    canListUsers,
    canQuickSale,
    canAccessGrocery,
    canViewAnalytics,
    canViewInventoryValuation,
    canViewSupplyBatches,
    canViewShifts,
    canViewApAging,
    canViewCustomers,
    canViewSalesIntelligence,
    canViewStorefrontOrders,
    canPathBRead,
    canPathBWrite,
    canViewSuppliers,
    canViewCategories,
    canRecordSupplierPayment,
    canReviewPaymentClaims,
    canReadFinanceExpenses,
    canWriteFinanceExpenses,
    canReadFinanceReports,
  } = useDashboard();
  const featureFlags = useFeatureFlags();
  const hubAlerts = useMemo(
    () =>
      hubAlertsFromBusiness({
        flags: featureFlags,
        volume: business?.hubAlerts?.volume,
      }),
    [featureFlags, business?.hubAlerts?.volume],
  );
  const showButcherCounter = isButcherPosEnabled(featureFlags) && canQuickSale;
  const hubRoleKey = me?.role?.key?.trim().toLowerCase() ?? "";
  const showClerkInHeader =
    (hubRoleKey === "owner" ||
      hubRoleKey === "admin" ||
      hubRoleKey === "administrator") &&
    !showButcherCounter;
  const shopEnabled = featureFlags?.shop !== false;

  const roleKey = me?.role?.key?.trim().toLowerCase();
  const canApproveStockTake = hasPermission(
    me?.permissions,
    Permission.StocktakeApprove,
  );
  const canViewOwnerSummary =
    roleKey !== "stock_manager" && roleKey !== "cashier";
  const canViewSupplyBills = canPathBRead || canViewApAging;
  const canOpenSupplyPay =
    canViewSupplyBills && (canRecordSupplierPayment || canViewApAging);
  const canViewCreditTabs = canViewCustomers;
  const canOpenCreditPay = canViewCreditTabs && canReviewPaymentClaims;
  // A restaurant, café or bar: this page speaks of orders, the floor and the menu, and leaves
  // out what only a shop with shelves uses (web orders, airtime, the online store). A food shop
  // that also lets rooms (a bar with a guest house above it) is still food-led here: lodging is an
  // add-on, so it must not drop the food tools. We judge "food-only" ignoring any lodging format.
  const storeTypesForFood = getBusinessStoreTypes(business).filter((t) => t !== "lodging");
  const foodOnly = isFoodOnlyStoreTypes(storeTypesForFood);
  const foodTables = foodOnly && isTableServiceStoreTypes(storeTypesForFood);
  const canManageMenu = hasPermission(me?.permissions, Permission.RestaurantMenuManage);
  const canShowWebOrders = canViewStorefrontOrders && shopEnabled && !foodOnly;

  const [period, setPeriod] = useState<Period>("today");
  const [pulse, setPulse] = useState<FinancePulseResponse | null>(null);
  const [prevPulse, setPrevPulse] = useState<FinancePulseResponse | null>(null);
  const [weekPl, setWeekPl] = useState<ProfitAndLossResponse | null>(null);
  const [prevWeekPl, setPrevWeekPl] = useState<ProfitAndLossResponse | null>(
    null,
  );
  const [weekRegister, setWeekRegister] =
    useState<SalesRegisterResponse | null>(null);
  const currency = business?.currency;
  const money = useCallback(
    (n: number | string | null | undefined) => fmtMoney(n, currency),
    [currency],
  );
  const [prevWeekRegister, setPrevWeekRegister] =
    useState<SalesRegisterResponse | null>(null);
  const [valuation, setValuation] =
    useState<InventoryValuationResponseRecord | null>(null);
  const [ownerSummary, setOwnerSummary] =
    useState<OwnerDashboardResponse | null>(null);
  const [batchDashboard, setBatchDashboard] =
    useState<BatchDashboardResponse | null>(null);
  const [expiryPipeline, setExpiryPipeline] =
    useState<InventoryExpiryPipelineResponse | null>(null);
  const [catalogueCount, setCatalogueCount] = useState<number | null>(null);
  const [chartPoints, setChartPoints] = useState<DailyRevenuePoint[]>([]);
  const [pace, setPace] = useState<{ trend: string; hourLabel: string } | null>(
    null,
  );
  const paceCache = useRef<{
    key: string;
    at: number;
    hours: { hour: number; revenue: number }[];
  } | null>(null);
  const [paymentBreakdown, setPaymentBreakdown] = useState<
    PaymentMethodBreakdownRow[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [justUpdated, setJustUpdated] = useState(false);
  const [supplyJustUpdated, setSupplyJustUpdated] = useState(false);
  const [creditJustUpdated, setCreditJustUpdated] = useState(false);
  const [recentTicks, setRecentTicks] = useState<RecentTick[]>([]);
  const [todaySupplies, setTodaySupplies] = useState<
    PathBSupplyListRowRecord[]
  >([]);
  const [openCreditTabs, setOpenCreditTabs] = useState<
    OutstandingTabRowRecord[]
  >([]);
  const [creditActivity, setCreditActivity] =
    useState<CreditsActivitySummaryRecord | null>(null);
  const [fixedCostCommitment, setFixedCostCommitment] = useState<number | null>(
    null,
  );
  const [payBillRow, setPayBillRow] = useState<PathBSupplyListRowRecord | null>(
    null,
  );
  const [payBillOpen, setPayBillOpen] = useState(false);
  const [payCreditTab, setPayCreditTab] =
    useState<OutstandingTabRowRecord | null>(null);
  const [payCreditOpen, setPayCreditOpen] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<HubHistoryTarget | null>(
    null,
  );
  const [marginLeaksOpen, setMarginLeaksOpen] = useState(false);
  const [profitPocketOpen, setProfitPocketOpen] = useState(false);
  const [startSupplyOpen, setStartSupplyOpen] = useState(false);
  const [newSupplyOpen, setNewSupplyOpen] = useState(false);
  const [newSupplySupplier, setNewSupplySupplier] =
    useState<SupplierRecord | null>(null);

  useEffect(() => {
    if (!openPocketFromQuery) return;
    if (!(canReadFinanceReports || canWriteFinanceExpenses)) return;
    setProfitPocketOpen(true);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("pocket");
    const qs = next.toString();
    router.replace(qs ? `?${qs}` : "/business", { scroll: false });
  }, [
    openPocketFromQuery,
    canReadFinanceReports,
    canWriteFinanceExpenses,
    router,
    searchParams,
  ]);
  const [openWebOrders, setOpenWebOrders] = useState<WebOrderSummary[]>([]);
  const [recentDrawouts, setRecentDrawouts] = useState<HubDrawout[]>([]);
  const [selectedCashiers, setSelectedCashiers] = useState<string[]>([]);
  const loadGen = useRef(0);
  const justUpdatedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const supplyJustUpdatedTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const creditJustUpdatedTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const webOrdersJustUpdatedTimer = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const [webOrdersJustUpdated, setWebOrdersJustUpdated] = useState(false);
  const [lastLiveUpdateAt, setLastLiveUpdateAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    // Wait until header branch/department seed finishes. An early fetch with
    // empty scope is treated as "all" and raced with the scoped fetch — which
    // made Stock value flip between totals like ~2.6m and ~4.6m.
    if (!headerScopeReady) return;

    const gen = ++loadGen.current;
    setRefreshing(true);
    try {
      await withSuppressedHttpErrorToasts(async () => {
      const todayRange = presetRange("today")!;
      const weekRange = presetRange("last7")!;
      const activeRange = period === "today" ? todayRange : weekRange;
      const prevRange = previousPeriod(activeRange.from, activeRange.to);
      const chartFrom =
        period === "today"
          ? toISODate(addDays(new Date(), -11))
          : weekRange.from;
      const chartTo = period === "today" ? toISODate(new Date()) : weekRange.to;
      const yesterday =
        period === "today"
          ? toISODate(addDays(parseISODate(chartTo), -1))
          : chartTo;
      const branch = branchId || undefined;
      const type = itemTypeId?.trim() || undefined;

      const ticksFrom = toISODate(addDays(new Date(), -7));
      const ticksTo = toISODate(new Date());

      const paceKey = `${chartFrom}|${yesterday}|${branch ?? ""}|${type ?? ""}`;
      const cachedPace = paceCache.current;
      const paceFresh =
        cachedPace != null &&
        cachedPace.key === paceKey &&
        Date.now() - cachedPace.at < 10 * 60 * 1000;
      const pacePromise =
        period === "today" &&
        canViewSalesIntelligence &&
        chartFrom <= yesterday
          ? paceFresh
            ? Promise.resolve(cachedPace)
            : fetchSalesByHour(chartFrom, yesterday, branch, type)
                .then((res) => {
                  const hours = (res.hours ?? []).map((row) => ({
                    hour: row.hour,
                    revenue: toNum(row.revenue),
                  }));
                  const next = { key: paceKey, at: Date.now(), hours };
                  paceCache.current = next;
                  return next;
                })
                .catch(() => null)
          : Promise.resolve(null);

      const [
        owner,
        v,
        catalogStats,
        chartReg,
        pulseRes,
        prevPulseRes,
        plRes,
        prevPlRes,
        weekReg,
        prevWeekReg,
        batchDash,
        expiryRes,
        openShiftsRes,
        recentSalesRes,
        suppliesRes,
        creditTabsRes,
        creditSummaryRes,
        webOrdersRes,
        paymentBreakdownRes,
        expenseSchedulesRes,
        paceRes,
      ] = await Promise.all([
        canViewOwnerSummary
          ? fetchDashboardOwnerSummary(branch, type).catch(() => null)
          : Promise.resolve(null),
        canViewInventoryValuation
          ? fetchInventoryValuation(branch, type).catch(() => null)
          : Promise.resolve(null),
        // Server-side count of sellable products (a family row plus its packs is
        // not "2 products"), same figure the Products page shows.
        fetchCatalogListStats(undefined, {
          branchId: branch,
          itemTypeId: type,
        }).catch(() => null),
        fetchSalesRegister(chartFrom, chartTo, branch, type).catch(() => null),
        fetchFinancePulse(activeRange.to, branch, type).catch(() => null),
        fetchFinancePulse(prevRange.to, branch, type).catch(() => null),
        period === "week"
          ? fetchFinancePL(
              activeRange.from,
              activeRange.to,
              branch,
              type,
            ).catch(() => null)
          : Promise.resolve(null),
        period === "week"
          ? fetchFinancePL(prevRange.from, prevRange.to, branch, type).catch(
              () => null,
            )
          : Promise.resolve(null),
        period === "week"
          ? fetchSalesRegister(
              activeRange.from,
              activeRange.to,
              branch,
              type,
            ).catch(() => null)
          : Promise.resolve(null),
        period === "week"
          ? fetchSalesRegister(
              prevRange.from,
              prevRange.to,
              branch,
              type,
            ).catch(() => null)
          : Promise.resolve(null),
        canViewSupplyBatches
          ? fetchBatchDashboard({ branchId: branch }).catch(() => null)
          : Promise.resolve(null),
        canViewSupplyBatches
          ? fetchInventoryExpiryPipeline(branch, undefined, type).catch(
              () => null,
            )
          : Promise.resolve(null),
        canViewShifts
          ? fetchShifts({
              branchId: branch,
              status: "OPEN",
              size: 30,
            }).catch(() => null)
          : Promise.resolve(null),
        canViewSalesIntelligence
          ? fetchRecentSalesTape(
              ticksFrom,
              ticksTo,
              branch,
              type,
              HUB_RECENT_SALE_ROW_LIMIT,
            ).catch(() => [] as RecentSaleTapeRow[])
          : Promise.resolve([] as RecentSaleTapeRow[]),
        canViewSupplyBills
          ? fetchPathBSupplies({
              branchId: branch,
              limit: HUB_SUPPLY_ROW_LIMIT,
            }).catch(() => [] as PathBSupplyListRowRecord[])
          : Promise.resolve([] as PathBSupplyListRowRecord[]),
        canViewCreditTabs
          ? fetchOutstandingTabs().catch(() => [] as OutstandingTabRowRecord[])
          : Promise.resolve([] as OutstandingTabRowRecord[]),
        canViewCreditTabs
          ? fetchCreditsActivitySummary(activeRange.from, activeRange.to).catch(
              () => null,
            )
          : Promise.resolve(null),
        canShowWebOrders
          ? fetchWebOrders(0, 50).catch(() => [] as WebOrderSummary[])
          : Promise.resolve([] as WebOrderSummary[]),
        canViewSalesIntelligence
          ? fetchPaymentsByMethod(
              activeRange.from,
              activeRange.to,
              branch,
              type,
            ).catch(() => [] as PaymentMethodBreakdownRow[])
          : Promise.resolve([] as PaymentMethodBreakdownRow[]),
        canReadFinanceExpenses
          ? fetchExpenseSchedules().catch(() => [])
          : Promise.resolve([]),
        pacePromise,
      ]);

      if (gen !== loadGen.current) return;

      setPulse(pulseRes ?? owner?.pulseToday ?? null);
      setPrevPulse(prevPulseRes);
      setWeekPl(plRes);
      setPrevWeekPl(prevPlRes);
      setWeekRegister(weekReg);
      setPrevWeekRegister(prevWeekReg);
      setValuation(v ?? null);
      setOwnerSummary(owner ?? null);
      setBatchDashboard(batchDash);
      setExpiryPipeline(expiryRes);
      setCatalogueCount(catalogStats?.products ?? null);
      setChartPoints(
        buildDailyRevenueSeries(chartReg?.days ?? [], chartFrom, chartTo),
      );
      const hourNow = shopClockHour();
      const typical =
        period === "today" && paceRes
          ? typicalRevenueThroughHour(
              paceRes.hours,
              inclusiveDayCount(chartFrom, yesterday),
              hourNow,
            )
          : null;
      const paceTrend =
        typical != null ? fmtTrendPct(toNum(pulseRes?.revenue), typical) : null;
      setPace(
        paceTrend
          ? {
              trend: paceTrend,
              hourLabel: `${String(hourNow).padStart(2, "0")}:00`,
            }
          : null,
      );
      setPaymentBreakdown(
        Array.isArray(paymentBreakdownRes) ? paymentBreakdownRes : [],
      );
      setRecentTicks(
        ticksFromTransactions(
          groupLinesIntoTransactions(
            Array.isArray(recentSalesRes) ? recentSalesRes : [],
          ),
          TICK_POOL_LIMIT,
        ),
      );
      setTodaySupplies(
        filterAndSortSupplyRows(
          Array.isArray(suppliesRes) ? suppliesRes : [],
          "today",
        ).slice(0, SUPPLY_DISPLAY_LIMIT),
      );
      setOpenCreditTabs(
        sortOutstandingTabs(
          Array.isArray(creditTabsRes) ? creditTabsRes : [],
        ).slice(0, CREDIT_TABS_DISPLAY_LIMIT),
      );
      setCreditActivity(creditSummaryRes);
      if (canReadFinanceExpenses && Array.isArray(expenseSchedulesRes)) {
        const hubNow = new Date();
        const hubYear = hubNow.getFullYear();
        const hubMonth = hubNow.getMonth() + 1;
        const branchScope = branch?.trim();
        const filteredSchedules = branchScope
          ? expenseSchedulesRes.filter(
              (s) => !s.branchId || s.branchId === branchScope,
            )
          : expenseSchedulesRes;
        setFixedCostCommitment(
          filteredSchedules.reduce(
            (sum, s) =>
              sum +
              monthlyCommitmentForSchedule({
                amount: Number(s.amount),
                frequency: s.frequency,
                startDate: s.startDate,
                endDate: s.endDate,
                active: s.active,
                year: hubYear,
                month: hubMonth,
              }),
            0,
          ),
        );
      } else {
        setFixedCostCommitment(null);
      }
      const branchScope = branch?.trim();
      const webRows = (Array.isArray(webOrdersRes) ? webOrdersRes : [])
        .filter((order) =>
          branchScope ? order.catalogBranchId === branchScope : true,
        )
        .filter(isOpenWebOrder)
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
        .slice(0, WEB_ORDERS_DISPLAY_LIMIT);
      setOpenWebOrders(webRows);

      const openShiftRows = openShiftsRes?.shifts ?? [];
      if (openShiftRows.length > 0) {
        const drawoutLists = await Promise.all(
          openShiftRows.map(async (shift) => {
            const list = await fetchShiftDrawouts(shift.id).catch(
              () => [] as DrawoutRecord[],
            );
            return list.map((row) => ({
              ...row,
              shiftCashierName: shift.cashierName,
            }));
          }),
        );
        if (gen !== loadGen.current) return;
        setRecentDrawouts(hubDrawoutsFromRecords(drawoutLists.flat()));
      } else {
        setRecentDrawouts([]);
      }
      });
    } catch {
      /* gracefully degrade */
    } finally {
      if (gen === loadGen.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [
    headerScopeReady,
    branchId,
    itemTypeId,
    canViewOwnerSummary,
    canViewInventoryValuation,
    canViewSupplyBatches,
    period,
    canViewSalesIntelligence,
    canViewSupplyBills,
    canViewCreditTabs,
    canViewShifts,
    canShowWebOrders,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (justUpdatedTimer.current) clearTimeout(justUpdatedTimer.current);
      if (supplyJustUpdatedTimer.current) {
        clearTimeout(supplyJustUpdatedTimer.current);
      }
      if (creditJustUpdatedTimer.current) {
        clearTimeout(creditJustUpdatedTimer.current);
      }
      if (webOrdersJustUpdatedTimer.current) {
        clearTimeout(webOrdersJustUpdatedTimer.current);
      }
    };
  }, []);

  const markLiveEvent = useCallback(() => {
    setJustUpdated(true);
    setLastLiveUpdateAt(Date.now());
    if (justUpdatedTimer.current) clearTimeout(justUpdatedTimer.current);
    justUpdatedTimer.current = setTimeout(() => {
      setJustUpdated(false);
      justUpdatedTimer.current = null;
    }, 2400);
  }, []);

  const markSupplyLiveEvent = useCallback(() => {
    setSupplyJustUpdated(true);
    if (supplyJustUpdatedTimer.current) {
      clearTimeout(supplyJustUpdatedTimer.current);
    }
    supplyJustUpdatedTimer.current = setTimeout(() => {
      setSupplyJustUpdated(false);
      supplyJustUpdatedTimer.current = null;
    }, 2400);
  }, []);

  const markCreditLiveEvent = useCallback(() => {
    setCreditJustUpdated(true);
    if (creditJustUpdatedTimer.current) {
      clearTimeout(creditJustUpdatedTimer.current);
    }
    creditJustUpdatedTimer.current = setTimeout(() => {
      setCreditJustUpdated(false);
      creditJustUpdatedTimer.current = null;
    }, 2400);
  }, []);

  const markWebOrdersLiveEvent = useCallback(() => {
    setWebOrdersJustUpdated(true);
    if (webOrdersJustUpdatedTimer.current) {
      clearTimeout(webOrdersJustUpdatedTimer.current);
    }
    webOrdersJustUpdatedTimer.current = setTimeout(() => {
      setWebOrdersJustUpdated(false);
      webOrdersJustUpdatedTimer.current = null;
    }, 2400);
  }, []);

  const openSupplyPay = useCallback((bill: PathBSupplyListRowRecord) => {
    setPayBillRow(bill);
    setPayBillOpen(true);
  }, []);

  const openCreditPay = useCallback((tab: OutstandingTabRowRecord) => {
    setPayCreditTab(tab);
    setPayCreditOpen(true);
  }, []);

  const openSupplyHistory = useCallback((bill: PathBSupplyListRowRecord) => {
    setHistoryTarget({
      kind: "supplier",
      supplierId: bill.supplierId,
      name: bill.supplierName?.trim() || "Supplier",
    });
  }, []);

  const openCreditHistory = useCallback((tab: OutstandingTabRowRecord) => {
    setHistoryTarget({
      kind: "credit",
      customerId: tab.customerId,
      name: tab.name?.trim() || "Customer",
      phone: tab.primaryPhone,
      balanceOwed: tab.balanceOwed,
    });
  }, []);

  const openShopperHistory = useCallback((order: WebOrderSummary) => {
    setHistoryTarget({
      kind: "shopper",
      name: order.customerName?.trim() || "Customer",
      phone: order.customerPhone,
      seed: order,
    });
  }, []);

  useBusinessHubRealtime({
    branchId,
    enabled: headerScopeReady,
    onInvalidate: () => {
      setLastLiveUpdateAt(Date.now());
      void load();
    },
    onLiveEvent: markLiveEvent,
    onSaleCompleted: () => {
      if (hubAlerts.beepOnSale) {
        playCashierChime("order", { volume: hubAlerts.volume });
      }
      markCreditLiveEvent();
    },
    onSupplyPosted: () => {
      if (hubAlerts.beepOnSupply) {
        playCashierChime("supply", { volume: hubAlerts.volume });
      }
      markSupplyLiveEvent();
    },
    onWebOrderEvent: () => {
      if (hubAlerts.beepOnSale) {
        playCashierChime("order", { volume: hubAlerts.volume });
      }
      markWebOrdersLiveEvent();
    },
  });

  // Desktop: sales made online reach this till through the background sync
  // (every ~2 min), which fires no live event here. Refresh on a timer while
  // the hub is visible so the figures and Live activity catch up on their own.
  useEffect(() => {
    if (!IS_DESKTOP || !headerScopeReady) return;
    let inFlight = false;
    const id = window.setInterval(() => {
      // Skip a tick while the previous refresh is still loading (slow till).
      if (document.hidden || inFlight) return;
      inFlight = true;
      void load().finally(() => {
        inFlight = false;
      });
    }, DESKTOP_HUB_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [headerScopeReady, load]);

  const isToday = period === "today";
  const hubPeriodRange = useMemo(() => {
    const todayRange = presetRange("today")!;
    const weekRange = presetRange("last7")!;
    return period === "today" ? todayRange : weekRange;
  }, [period]);
  const hubPeriodLabel = isToday ? "Today" : "This week";

  const revenue = isToday ? toNum(pulse?.revenue) : toNum(weekPl?.revenue);
  const prevRevenue = isToday
    ? toNum(prevPulse?.revenue)
    : toNum(prevWeekPl?.revenue);
  const grossProfit = isToday
    ? toNum(pulse?.grossProfit)
    : toNum(weekPl?.grossProfit);
  const orders = isToday
    ? (pulse?.salesCount ?? null)
    : weekRegister
      ? toNum(weekRegister.totalQty)
      : null;
  const prevOrders = isToday
    ? (prevPulse?.salesCount ?? null)
    : prevWeekRegister
      ? toNum(prevWeekRegister.totalQty)
      : null;
  const salesCountForTicket = isToday ? (pulse?.salesCount ?? null) : null;
  const ticket = averageTicket(revenue, salesCountForTicket);
  const margin = canViewAnalytics
    ? marginPct(revenue, grossProfit, isToday ? pulse?.grossMarginPct : null)
    : null;

  const revenueTrend = fmtTrendPct(revenue, prevRevenue);
  const ordersTrend = fmtTrendPct(orders ?? 0, prevOrders ?? 0);
  const revenueBreakdown = useMemo(() => {
    if (!canViewSalesIntelligence) return null;
    const { cash, mpesa, credit } = paymentTenderTotals(paymentBreakdown);
    return {
      cash: money(cash.amount),
      mpesa: money(mpesa.amount),
      credit: money(credit.amount),
    };
  }, [canViewSalesIntelligence, money, paymentBreakdown]);
  const revenueFooterTone = !revenueTrend
    ? "muted"
    : revenueTrend.startsWith("-") || revenueTrend.startsWith("<-")
      ? "muted"
      : "positive";
  const profitTone =
    grossProfit < 0 || (margin != null && margin < 0) ? "negative" : "positive";

  const openShifts = pulse?.openShifts ?? 0;
  const lowStockCount = batchDashboard?.lowStockProducts?.length ?? 0;
  const expiringCount = expiringBatchCount(batchDashboard, expiryPipeline);
  const payablesOpen = payablesTotalOpen(ownerSummary);

  // Two small queues for Needs you: payment claims to confirm, and today's count lines to review.
  // Each is loaded only for someone who can act on it; a failure just leaves it out.
  const [paymentClaimsWaiting, setPaymentClaimsWaiting] = useState(0);
  const [countLinesToReview, setCountLinesToReview] = useState(0);
  useEffect(() => {
    let cancelled = false;
    if (canReviewPaymentClaims) {
      listSubmittedPaymentClaims()
        .then((claims) => {
          if (!cancelled) setPaymentClaimsWaiting(Array.isArray(claims) ? claims.length : 0);
        })
        .catch(() => {
          if (!cancelled) setPaymentClaimsWaiting(0);
        });
    } else {
      setPaymentClaimsWaiting(0);
    }
    if (canApproveStockTake && branchId) {
      fetchDailyAuditReview(branchId)
        .then((review) => {
          if (cancelled) return;
          const lines = Array.isArray(review?.lines) ? review.lines : [];
          setCountLinesToReview(lines.filter((line) => !line.reviewedAt).length);
        })
        .catch(() => {
          if (!cancelled) setCountLinesToReview(0);
        });
    } else {
      setCountLinesToReview(0);
    }
    return () => {
      cancelled = true;
    };
  }, [canReviewPaymentClaims, canApproveStockTake, branchId, lastLiveUpdateAt]);

  const actionItems = useMemo(
    () =>
      buildActionItems({
        openShifts,
        lowStockCount,
        batchDashboard,
        expiryPipeline,
        // Undefined says nothing about an online store; a restaurant's web page is its menu.
        storefrontEnabled: foodOnly ? undefined : business?.storefront?.enabled,
        openWebOrders: openWebOrders.length,
        payablesOpen,
        canViewShifts,
        canViewSupplyBatches,
        canManageBusinessSettings,
        canViewApAging,
        canViewStorefrontOrders: canShowWebOrders,
        paymentClaimsWaiting,
        canReviewPaymentClaims,
        countLinesToReview,
        canApproveStockTake,
      }),
    [
      foodOnly,
      batchDashboard,
      business?.storefront?.enabled,
      canManageBusinessSettings,
      canShowWebOrders,
      canViewApAging,
      canViewShifts,
      canViewSupplyBatches,
      expiryPipeline,
      lowStockCount,
      openShifts,
      openWebOrders.length,
      payablesOpen,
      paymentClaimsWaiting,
      canReviewPaymentClaims,
      countLinesToReview,
      canApproveStockTake,
    ],
  );

  const showAttentionSection =
    canViewShifts ||
    canViewSupplyBatches ||
    canManageBusinessSettings ||
    canViewApAging ||
    canShowWebOrders ||
    canReviewPaymentClaims ||
    canApproveStockTake;

  const chartRevenue = chartPoints.map((p) => p.value);
  const salesEmpty = isHubSalesEmpty(revenue, orders, chartRevenue);
  // A restaurant, café or bar sells from its menu, not a shelf: with no products it is still
  // open, so it gets the ordinary hub and not "stock the shelves".
  // A food-led shop (a bar or restaurant, rooms or not) sells no shelf products, so an empty
  // catalogue is not "shop not ready" — it should never be nudged to add products (ADR 0031).
  const shopNotReady = catalogueCount === 0 && !isFoodLedBusiness(business);

  // Configure-shop can finish with an empty shelf. When sellable items appear
  // (import, manual create, etc.), mark onboarding completed so setup progress
  // and first-sale CTAs take over.
  useEffect(() => {
    if (!canManageBusinessSettings) {
      return;
    }
    if (catalogueCount == null || catalogueCount <= 0) {
      return;
    }
    const local = getOnboardingQuestionnaireState();
    const server = business?.onboarding?.status?.trim().toLowerCase() ?? "";
    const status = server || local.status;
    if (status === "completed" || status === "idle") {
      return;
    }
    // A shop with sellable items is operational — onboarding is done, whatever
    // step the questionnaire reached. (Previously this required step >= the
    // stock step, so a shop set up outside the questionnaire stayed
    // pending/active and re-opened onboarding on every sign-in.)
    completeOnboardingQuestionnaire(local.answers);
  }, [
    canManageBusinessSettings,
    catalogueCount,
    business?.onboarding?.status,
  ]);

  const headline = buildPulseHeadline({
    period,
    revenue,
    prevRevenue,
    orders,
    chartPoints,
    salesEmpty,
  });
  const chartAriaLabel = isToday
    ? "Daily revenue over the last twelve days"
    : "Daily revenue over the last seven days";

  const pulseMetrics = useMemo(() => {
    const metrics = [
      {
        label: isToday ? "Orders" : "Units sold",
        value: fmtCount(orders),
        hint: ordersTrend ?? (isToday ? "Completed sales" : "Quantity moved"),
        tone: (!ordersTrend
          ? "muted"
          : ordersTrend.startsWith("-") || ordersTrend.startsWith("<-")
            ? "muted"
            : "positive") as "muted" | "positive",
        href: APP_ROUTES.salesTransactions,
      },
      {
        label: "Gross profit",
        value: canViewAnalytics ? money(grossProfit) : "—",
        hint: canViewAnalytics
          ? margin != null
            ? `${fmtPct(margin)} margin`
            : "After cost of goods"
          : "Analytics access required",
        tone: (canViewAnalytics ? profitTone : "muted") as
          | "muted"
          | "positive"
          | "negative",
        href:
          canViewAnalytics && !canViewSalesIntelligence && !canReadFinanceReports
            ? APP_ROUTES.analytics
            : undefined,
        actions:
          canViewAnalytics &&
          (canViewSalesIntelligence ||
            canReadFinanceReports ||
            canWriteFinanceExpenses)
            ? [
                ...(canViewSalesIntelligence &&
                (grossProfit < 0 || (margin != null && margin < 0))
                  ? [
                      {
                        label: "Why negative?",
                        onClick: () => setMarginLeaksOpen(true),
                        emphasize: true,
                      },
                    ]
                  : canViewSalesIntelligence && Math.abs(grossProfit) > 0.009
                    ? [
                        {
                          label: "See items",
                          onClick: () => setMarginLeaksOpen(true),
                        },
                      ]
                    : []),
                ...(canReadFinanceReports || canWriteFinanceExpenses
                  ? [
                      {
                        label: "Pocket cash…",
                        onClick: () => setProfitPocketOpen(true),
                      },
                      {
                        label: "Calendar",
                        onClick: () => router.push(APP_ROUTES.profitPocketing),
                      },
                    ]
                  : []),
              ]
            : undefined,
      },
      {
        label: isToday ? "Avg ticket" : "Avg / day",
        value: isToday
          ? ticket != null
            ? money(ticket)
            : "—"
          : chartPoints.length > 0
            ? money(revenue / chartPoints.length)
            : "—",
        hint: isToday
          ? ticket != null
            ? "Revenue ÷ sales"
            : "Needs at least one sale"
          : "Across this week's window",
        href: APP_ROUTES.sales,
      },
      {
        label: "Open shifts",
        value: fmtCount(openShifts),
        hint: openShifts > 0 ? "Needs review" : "All closed",
        tone: (openShifts > 0 ? "warning" : "muted") as "warning" | "muted",
        href: APP_ROUTES.shifts,
      },
      ...(canReadFinanceExpenses &&
      fixedCostCommitment != null &&
      fixedCostCommitment > 0
        ? [
            {
              label: "Fixed costs",
              value: money(fixedCostCommitment),
              hint: "Committed this month",
              tone: "muted" as const,
              href: APP_ROUTES.fixedCosts,
            },
          ]
        : []),
    ];
    return metrics;
  }, [
    canViewAnalytics,
    canViewSalesIntelligence,
    canReadFinanceReports,
    canWriteFinanceExpenses,
    chartPoints.length,
    grossProfit,
    isToday,
    margin,
    openShifts,
    orders,
    ordersTrend,
    profitTone,
    revenue,
    ticket,
    canReadFinanceExpenses,
    fixedCostCommitment,
    money,
    router,
  ]);

  const stockItems = useMemo(() => {
    const items = [];
    if (canViewInventoryValuation) {
      items.push({
        id: "catalogue",
        label: "Products",
        value: fmtCount(catalogueCount),
        detail:
          catalogueCount && catalogueCount > 0
            ? "Items you can sell"
            : "Add products to start selling",
        href: APP_ROUTES.products,
        tone: (catalogueCount && catalogueCount > 0 ? "ok" : "watch") as
          | "ok"
          | "watch",
      });
      items.push({
        id: "stock-value",
        label: "Stock value",
        value: money(valuation?.totalExtensionValue),
        detail: "Inventory at cost on hand",
        href: APP_ROUTES.inventoryValuation,
        tone: "ok" as const,
      });
      items.push({
        id: "branches",
        label: "Branches with stock",
        value: fmtCount(valuation?.byBranch?.length ?? null),
        detail: "Locations holding inventory",
        href: APP_ROUTES.branches,
        tone: "ok" as const,
      });
    }
    if (canViewSupplyBatches && lowStockCount > 0) {
      items.push({
        id: "low-stock",
        label: "Low stock",
        value: fmtCount(lowStockCount),
        detail: "Products below reorder comfort",
        href: APP_ROUTES.inventoryRestock,
        tone: "alert" as const,
      });
    }
    if (canViewSupplyBatches && expiringCount > 0) {
      items.push({
        id: "expiring",
        label: "Expiring soon",
        value: fmtCount(expiringCount),
        detail: "Batches to clear or discount",
        href: APP_ROUTES.inventorySupplyBatches,
        tone: "alert" as const,
      });
    }
    if (canViewApAging && payablesOpen > 0) {
      items.push({
        id: "payables",
        label: "Open payables",
        value: money(payablesOpen),
        detail: "Supplier bills still outstanding",
        href: APP_ROUTES.purchasingApAging,
        tone: "watch" as const,
      });
    }
    return items;
  }, [
    canViewApAging,
    canViewInventoryValuation,
    canViewSupplyBatches,
    catalogueCount,
    expiringCount,
    lowStockCount,
    payablesOpen,
    valuation?.byBranch?.length,
    valuation?.totalExtensionValue,
  ]);

  const canAddSupplier = canWriteSuppliers(me, business);
  const canAddSupplies =
    canPathBWrite && canViewSuppliers && canViewCategories;

  const deliverySeedSuppliers = useMemo(() => {
    const out: { id: string; name: string }[] = [];
    const seen = new Set<string>();
    for (const row of todaySupplies) {
      const id = row.supplierId?.trim();
      const name = row.supplierName?.trim();
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name });
      if (out.length >= 6) break;
    }
    return out;
  }, [todaySupplies]);

  const openStartSupply = useCallback(() => {
    setStartSupplyOpen(true);
  }, []);

  const onPickSupplySupplier = useCallback((supplier: SupplierRecord) => {
    setNewSupplySupplier(supplier);
    setNewSupplyOpen(true);
  }, []);

  /** "Again from" shortcut: skip choosing, go straight to counting. */
  const onPickRecentSupplySupplier = useCallback(
    async (recent: RecentSupplier): Promise<boolean> => {
      const supplier = await findActiveSupplier(recent.id);
      if (!supplier) {
        forgetSupplySupplier(recent.id);
        toast.message(
          `${recent.name} is no longer an active supplier. Choose another.`,
        );
        return false;
      }
      rememberSupplySupplier(supplier);
      onPickSupplySupplier(supplier);
      return true;
    },
    [onPickSupplySupplier],
  );

  /** Where the money panel leads: the sales behind the figure, the receipts, the day's takings. */
  const heroLinks = useMemo(
    () =>
      canViewSalesIntelligence
        ? [
            { label: "Sales", href: APP_ROUTES.sales },
            { label: "Receipts", href: APP_ROUTES.salesTransactions },
            { label: "Takings", href: APP_ROUTES.paymentsDayLedger },
          ]
        : [],
    [canViewSalesIntelligence],
  );

  /**
   * One list of shortcuts, the same on a phone and a laptop: the jobs a shop reaches for between
   * sales that the bottom bar (Today, Products, Sell, Stock) and the sidebar do not already put
   * one tap away. Most frequent first; at most HUB_SHORTCUT_LIMIT are shown.
   */
  const shortcutLinks = useMemo(() => {
    // A guest house, or a bar with rooms above it, starts its shift at the front desk.
    const lodgingLink: JumpInLink | null = isLodgingBusiness(business)
      ? { href: APP_ROUTES.rooms, label: "Front desk", hint: "Who's in, arriving, leaving", icon: BedDouble, group: "Sell" }
      : null;
    // A supplier reaches for its trade desk before anything a shop counter has.
    const supplierLinks: JumpInLink[] = [];
    if (isSupplierBusiness(business) && hasPermission(me?.permissions, Permission.StorefrontOrdersRead)) {
      supplierLinks.push({
        href: APP_ROUTES.storefrontTradeOrders,
        label: IS_DESKTOP ? "Trade orders (online)" : "Trade desk",
        hint: IS_DESKTOP ? "Answered in your online shop" : "Orders to answer and dispatch",
        icon: Truck,
        group: "Trade",
      });
      if (canManageBusinessSettings && !IS_DESKTOP) {
        supplierLinks.push({
          href: APP_ROUTES.storefrontSupplierPage,
          label: "Your page",
          hint: "How shops see you on Kiosk",
          icon: Store,
          group: "Trade",
        });
      }
    }
    const expenseLink: JumpInLink | null =
      canWriteFinanceExpenses || canReadFinanceExpenses
        ? { href: APP_ROUTES.expenses, label: "Add expense", hint: "Log a cost", icon: Receipt, group: "Money" }
        : null;
    // Owners need a visible way to add or manage locations without going through the header
    // menu. Keep it near the front so it survives the shortcut limit on busy shops.
    const branchesLink: JumpInLink | null = canManageBusinessSettings
      ? { href: APP_ROUTES.branches, label: "Branches", hint: "Locations, tills and receipts", icon: MapPin, group: "People" }
      : null;

    const links: JumpInLink[] = [];
    if (foodOnly) {
      // The floor, counter and kitchen are on the bottom bar and in the sidebar; these are the menu jobs.
      const isBar = foodTillKind(getBusinessStoreTypes(business)) === "bar";
      if (canManageMenu) {
        links.push(
          isBar
            ? { href: `${APP_ROUTES.restaurantMenu}?add=1`, label: "Add a drink", hint: "Opens the menu, ready to add", icon: Wine, group: "Menu" }
            : { href: `${APP_ROUTES.restaurantMenu}?add=1`, label: "Add a dish", hint: "Opens the menu, ready to add", icon: Plus, group: "Menu" },
        );
      }
      links.push(
        { href: APP_ROUTES.restaurantMenu, label: "Menu", hint: "Dishes, prices, pictures", icon: BookOpenText, group: "Menu" },
        { href: APP_ROUTES.restaurantPantry, label: "Pantry", hint: "What your stock can make", icon: Package, group: "Menu" },
        { href: `${APP_ROUTES.restaurantMenu}/print`, label: "Print the menu", hint: "Or save a PDF", icon: Receipt, group: "Menu" },
      );
      if (canManageMenu) {
        links.push({ href: `${APP_ROUTES.restaurantMenu}/qr`, label: "QR codes", hint: "For tables and the door", icon: ScanLine, group: "Menu" });
      }
      links.push({ href: APP_ROUTES.restaurantReports, label: "Menu sales", hint: "What sold, and how fast", icon: BarChart3, group: "Insight" });
      if (expenseLink) links.push(expenseLink);
      links.push({ href: APP_ROUTES.sales, label: "Sales", hint: "Receipts and refunds", icon: ShoppingCart, group: "Sell" });
    } else {
      // A salon has no shelves; a wholesaler's buyers have trade accounts, not tabs. Neither gets
      // the shelf or tab shortcuts the sidebar also leaves out for them.
      const serviceOnly = isServiceOnlyBusiness(business);
      const wholesaleOnly = isWholesaleOnlyBusiness(business);
      if (canViewSalesIntelligence && !serviceOnly && !wholesaleOnly) {
        links.push({ href: APP_ROUTES.creditsOnTab, label: "Collect a tab", hint: "Who owes you money", icon: CreditCard, group: "Money" });
      } else if (canViewCustomers) {
        links.push({ href: APP_ROUTES.customers, label: "Customers", hint: "Directory and history", icon: Users, group: "Customers" });
      }
      if (expenseLink) links.push(expenseLink);
      if (canShowWebOrders) {
        links.push({ href: APP_ROUTES.storefrontWebOrders, label: "Online orders", hint: "Pickups waiting", icon: Store, group: "Sell" });
      }
      if (!serviceOnly && (canApproveStockTake || canViewSupplyBatches)) {
        links.push({ href: APP_ROUTES.inventoryStockTakeBatches, label: "Count stock", hint: "Count in batches", icon: ClipboardCheck, group: "Stock" });
      }
      if (!serviceOnly && canViewSupplyBatches) {
        links.push({ href: APP_ROUTES.inventoryRestock, label: "Restock", hint: "What is running out", icon: Package, group: "Stock" });
        links.push({ href: APP_ROUTES.inventorySupplyBatchPulse, label: "Batch pulse", hint: "Sell-through by supplier", icon: Activity, group: "Stock" });
      }
      if (showButcherCounter) {
        links.push({ href: APP_ROUTES.butcher, label: "Butcher", hint: "Weigh, cut, and sell", icon: ScanLine, group: "Sell" });
      }
      if (canAccessGrocery) {
        links.push({ href: APP_ROUTES.clerk, label: "Clerk", hint: "Department counter · forward to till", icon: Store, group: "Sell" });
      }
      if (!serviceOnly && canApproveStockTake) {
        links.push({ href: APP_ROUTES.inventoryStockTakeDailyAuditReview, label: "Count review", hint: "Approve today's count", icon: ClipboardList, group: "Stock" });
      }
      if (canAddSupplier) {
        links.push({ href: `${APP_ROUTES.suppliers}?new=1`, label: "Add supplier", hint: "New vendor", icon: Truck, group: "Stock" });
      }
      if (canViewAnalytics) {
        links.push({ href: APP_ROUTES.analytics, label: "Trends", hint: "Trends and margins", icon: BarChart3, group: "Insight" });
      }
      if (canListUsers) {
        links.push({ href: APP_ROUTES.users, label: "Staff", hint: "Roles, access, staff", icon: Users, group: "People" });
      }
    }
    const all = [
      ...supplierLinks,
      ...(lodgingLink ? [lodgingLink] : []),
      ...(branchesLink ? [branchesLink] : []),
      ...links,
    ];
    const seen = new Set<string>();
    return all.filter((link) => {
      if (seen.has(link.href)) return false;
      seen.add(link.href);
      return true;
    });
  }, [
    business,
    me,
    foodOnly,
    canManageMenu,
    canManageBusinessSettings,
    canWriteFinanceExpenses,
    canReadFinanceExpenses,
    canViewSalesIntelligence,
    canViewCustomers,
    canShowWebOrders,
    canApproveStockTake,
    canViewSupplyBatches,
    showButcherCounter,
    canAccessGrocery,
    canAddSupplier,
    canViewAnalytics,
    canListUsers,
  ]);

  const cashierNames = useMemo(() => {
    const fromSales = cashiersFromTicks(recentTicks);
    const fromDrawouts = cashiersFromDrawouts(recentDrawouts);
    const seen = new Set(fromSales.map((name) => name.toLowerCase()));
    const names = [...fromSales];
    for (const name of fromDrawouts) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
    return names;
  }, [recentTicks, recentDrawouts]);
  const tickLanes = useMemo(() => {
    if (selectedCashiers.length >= 3) {
      return [];
    }
    if (selectedCashiers.length === 0) {
      const drawouts = filterDrawoutsByCashiers(recentDrawouts, []);
      return [
        {
          key: "floor",
          title: "Floor tape",
          subtitle:
            drawouts.length > 0
              ? "Open-shift sales & drawouts"
              : "Last 3 · every cashier",
          ticks: filterTicksByCashiers(recentTicks, []),
          drawouts,
          showCashier: true,
          accent: "teal" as const,
        },
      ];
    }
    return selectedCashiers.map((name, index) => {
      const drawouts = filterDrawoutsByCashiers(recentDrawouts, [name]);
      const short = name.split(/\s+/)[0] ?? name;
      return {
        key: name,
        title: name,
        subtitle:
          drawouts.length > 0 ? `Open shift · ${short}` : `Last 3 · ${short}`,
        ticks: filterTicksByCashiers(recentTicks, [name]),
        drawouts,
        showCashier: false,
        accent: (index === 0 ? "teal" : "ink") as "teal" | "ink",
      };
    });
  }, [recentTicks, recentDrawouts, selectedCashiers]);
  const dualLanes = tickLanes.length === 2;
  const galleryOpen = selectedCashiers.length >= 3;
  const showTillStage =
    canViewSalesIntelligence && !shopNotReady && !salesEmpty;
  /** Clean right rail: needs you, live activity, shortcuts, payment, tills. */
  const showCleanRail = !shopNotReady && !galleryOpen;
  const showAttention =
    showAttentionSection && !(actionItems.length === 0 && salesEmpty);
  const renderAttention = () =>
    actionItems.length > 0 ? (
      <ActionItemsStrip items={actionItems} />
    ) : (
      <HubAllClear />
    );

  useEffect(() => {
    setSelectedCashiers((prev) => {
      const next = prev
        .map((name) => {
          const match = cashierNames.find(
            (candidate) => candidate.toLowerCase() === name.toLowerCase(),
          );
          return match ?? null;
        })
        .filter((name): name is string => Boolean(name));
      const unique: string[] = [];
      const seen = new Set<string>();
      for (const name of next) {
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(name);
      }
      if (
        unique.length === prev.length &&
        unique.every((name, i) => name === prev[i])
      ) {
        return prev;
      }
      return unique;
    });
  }, [cashierNames]);

  const topMovers = ownerSummary?.topSkusLast30Days ?? [];
  const showMovers = canViewOwnerSummary && topMovers.length > 0;
  const canShowPaymentMethod =
    hasPermission(me?.permissions, Permission.PaymentsGatewaysRead) ||
    hasPermission(me?.permissions, Permission.PaymentsGatewaysWrite);
  const canShowAirtime =
    !foodOnly &&
    (hasPermission(me?.permissions, Permission.AirtimeRead) ||
      hasPermission(me?.permissions, Permission.AirtimeManage) ||
      hasPermission(me?.permissions, Permission.AirtimeSell));
  const showSetupPanel =
    canShowPaymentMethod || canShowAirtime || canManageBusinessSettings;

  const tenderTotals = useMemo(() => {
    if (!canViewSalesIntelligence) return null;
    return paymentTenderTotals(paymentBreakdown);
  }, [canViewSalesIntelligence, paymentBreakdown]);

  const hubKpis = useMemo((): HubKpi[] => {
    const profitActions =
      canViewAnalytics &&
      (canViewSalesIntelligence ||
        canReadFinanceReports ||
        canWriteFinanceExpenses)
        ? [
            ...(canViewSalesIntelligence &&
            (grossProfit < 0 || (margin != null && margin < 0))
              ? [
                  {
                    label: "Why negative?",
                    onClick: () => setMarginLeaksOpen(true),
                    emphasize: true,
                  },
                ]
              : canViewSalesIntelligence && Math.abs(grossProfit) > 0.009
                ? [
                    {
                      label: "See items",
                      onClick: () => setMarginLeaksOpen(true),
                      emphasize: true,
                    },
                  ]
                : []),
            ...(canReadFinanceReports || canWriteFinanceExpenses
              ? [
                  {
                    label: "Pocket cash",
                    onClick: () => setProfitPocketOpen(true),
                  },
                ]
              : []),
          ]
        : undefined;

    return [
      {
        id: "revenue",
        label: "Revenue",
        value: money(revenue),
        trend: revenueTrend,
        hint: isToday ? "vs. yesterday" : "vs. last week",
        icon: BarChart3,
        tint: "teal",
        href: APP_ROUTES.sales,
      },
      {
        id: "profit",
        label: "Gross profit",
        value: canViewAnalytics ? money(grossProfit) : "—",
        hint: canViewAnalytics
          ? margin != null
            ? `${fmtPct(margin)} margin`
            : "After cost of goods"
          : "Analytics access required",
        icon: CircleDollarSign,
        tint: "emerald",
        actions: profitActions,
      },
      {
        id: "orders",
        label: isToday ? "Orders" : "Units sold",
        value: fmtCount(orders),
        trend: ordersTrend,
        hint: isToday ? "vs. yesterday" : "Quantity moved",
        icon: ShoppingCart,
        tint: "violet",
        href: APP_ROUTES.salesTransactions,
      },
      {
        id: "ticket",
        label: isToday ? "Avg. ticket" : "Avg / day",
        value: isToday
          ? ticket != null
            ? money(ticket)
            : "—"
          : chartPoints.length > 0
            ? money(revenue / chartPoints.length)
            : "—",
        hint: isToday ? "Revenue ÷ sales" : "Across this week",
        icon: CreditCard,
        tint: "amber",
        href: APP_ROUTES.sales,
      },
    ];
  }, [
    canReadFinanceReports,
    canViewAnalytics,
    canViewSalesIntelligence,
    canWriteFinanceExpenses,
    chartPoints.length,
    grossProfit,
    isToday,
    margin,
    money,
    orders,
    ordersTrend,
    revenue,
    revenueTrend,
    ticket,
  ]);

  const canExportReports = hasPermission(me?.permissions, Permission.ReportsExport);
  // The reports and their delivery moved to Sales; Today keeps the way there, under Shortcuts.
  const reportsLink = canExportReports ? (
    <Link
      href={`${APP_ROUTES.sales}#reports`}
      className="group inline-flex min-h-11 items-center gap-1 self-start px-0.5 text-[12px] font-medium text-[var(--hub-accent,#1D4B3B)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hub-accent,#1D4B3B)]/35"
    >
      Download reports
      <ChevronRight
        className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:transform-none"
        aria-hidden
      />
    </Link>
  ) : null;
  // A shop that sells services and has nothing on a shelf runs on its floor: the service page
  // takes the lead and the "stock the shelves" wording steps aside. Product shops are untouched.
  const serviceFloor = !IS_DESKTOP && isServiceBusiness(business);
  const serviceHome = serviceFloor && shopNotReady;

  const loadDayDrill = useCallback(
    async (day: string) => {
      if (!canViewSalesIntelligence) return null;
      try {
        const res = await fetchSalesByHour(
          day,
          day,
          branchId || undefined,
          itemTypeId?.trim() || undefined,
        );
        let peakHour: number | null = null;
        let peakRevenue = -1;
        const hours = (res.hours ?? []).map((row) => {
          const hourRevenue = toNum(row.revenue);
          if (hourRevenue > peakRevenue) {
            peakRevenue = hourRevenue;
            peakHour = row.hour;
          }
          return { hour: row.hour, revenue: hourRevenue };
        });
        return {
          saleCount: res.saleCount ?? 0,
          peakHour,
          hours,
        };
      } catch {
        return null;
      }
    },
    [branchId, canViewSalesIntelligence, itemTypeId],
  );

  if (loading) return <BusinessHubSkeleton />;

  return (
    <BusinessPageLayout
      title={serviceHome ? null : shopNotReady ? "Open the shop" : null}
      description={
        serviceHome
          ? null
          : shopNotReady
          ? "Stock the shelves, dress the window, then invite the people who will sell. The till waits until there is something to sell."
          : null
      }
      setupHome={shopNotReady}
      // Today's own tab strip is gone: Setup, Staff and the store room live in the sidebar and More.
      showNav={false}
      toolbarLeading={
        shopNotReady ? null : (
          <PeriodToggle value={period} onChange={setPeriod} />
        )
      }
      headerActions={
        <>
          {showClerkInHeader ? (
            <Link
              href={APP_ROUTES.clerk}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--hub-rule,#E7E3D8)] bg-white px-2.5 text-[12px] font-semibold text-[var(--hub-ink,#14211C)] transition-colors hover:border-[#0f766e] hover:text-[#0f766e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/35"
            >
              <Store className="size-3.5 shrink-0" aria-hidden />
              Clerk
            </Link>
          ) : null}
          <ChoosePackageButton />
          <HubLiveStatus
            businessActive={business?.active !== false}
            lastLiveUpdateAt={lastLiveUpdateAt}
            justUpdated={justUpdated}
          />
          <button
            type="button"
            onClick={() => void load()}
            disabled={refreshing}
            className={cn(HUB_ICON_BTN)}
            aria-label="Refresh business hub"
          >
            <RefreshCw
              className={cn("size-3.5", refreshing && "animate-spin")}
              aria-hidden
            />
          </button>
        </>
      }
      stage={
        showTillStage ? (
          <CashierStageTabs
            cashiers={cashierNames}
            selected={selectedCashiers}
            onChange={setSelectedCashiers}
          />
        ) : null
      }
    >
      <div
        className={cn(
          "mx-auto w-full max-w-5xl",
          showTillStage && "max-w-6xl xl:max-w-7xl",
          dualLanes && "max-w-7xl",
          serviceFloor && "max-w-[1400px]",
        )}
      >
        <div className="flex flex-col gap-3">
          {canManageBusinessSettings ? (
            <QuestionnaireResumeBanner
              businessOnboardingStatus={business?.onboarding?.status}
              // A shop that only sells services has no shelves to stock; a food-led shop (a
              // restaurant, café or bar, rooms or not) sells dishes first and packaged products
              // only if it wants to — lodging does not make it a product shop (ADR 0031).
              catalogEmpty={
                catalogueCount === 0 &&
                !isServiceOnlyBusiness(business) &&
                !isFoodLedBusiness(business)
              }
            />
          ) : null}
          {canManageBusinessSettings ? <SetupProgressBanner /> : null}
          {isPharmacyBusiness(business) &&
          !IS_DESKTOP &&
          hasPermission(me?.permissions, Permission.CatalogItemsRead) ? (
            <PharmacyHubNotice
              branchId={branchId ?? null}
              canReadStock={hasPermission(me?.permissions, Permission.InventoryRead)}
            />
          ) : null}
          {serviceFloor ? (
            <ServiceFloorPanel
              branchId={branchId ?? null}
              business={business}
              shopName={business?.branding?.displayName?.trim() || business?.name?.trim() || ""}
              canSell={hasPermission(me?.permissions, Permission.SalesSell)}
              canSeeMoney={hasPermission(me?.permissions, Permission.CommissionsRead)}
            />
          ) : null}

          <div
            className={cn(
              "flex flex-col gap-6 xl:grid xl:items-start xl:gap-6",
              showCleanRail &&
                "xl:grid-cols-[minmax(0,1fr)_minmax(280px,320px)]",
            )}
          >
            <div className="flex min-w-0 flex-col gap-3">
              {shopNotReady ? (
                <div
                  className={cn(
                    "flex flex-col gap-2",
                    serviceHome && "xl:grid xl:grid-cols-2",
                  )}
                >
                  <div className={cn(serviceHome && "xl:col-span-2")}>
                    <ShopOpenBoard
                      shopName={
                        business?.branding?.displayName?.trim() ||
                        business?.name?.trim() ||
                        ""
                      }
                      shopHost={
                        business?.primaryDomain?.trim() ||
                        (business?.slug?.trim()
                          ? `${business.slug.trim()}.${PLATFORM_DOMAIN}`
                          : null)
                      }
                      storefrontEnabled={Boolean(business?.storefront?.enabled)}
                      themeId={business?.storefront?.storeThemeId}
                      landingTemplateId={business?.storefront?.landingTemplateId}
                      logoUrl={business?.branding?.logoUrl}
                      brandPrimary={business?.branding?.primaryColor}
                      hours={business?.storefront?.landingContent?.hours}
                      address={business?.storefront?.landingContent?.address}
                      currency={business?.currency}
                      shopEnabled={shopEnabled}
                      canManageStorefront={canManageBusinessSettings}
                      canListUsers={canListUsers}
                      hideShelf={serviceHome}
                    />
                  </div>
                  <ReceiveMpesaSetupCard
                    compact
                    ownerPhone={me?.phone}
                    countryCode={business?.countryCode}
                    permissions={me?.permissions}
                  />
                  <AirtimeFloatHubCard
                    ownerPhone={me?.phone}
                    permissions={me?.permissions}
                  />
                  {canManageBusinessSettings ? (
                    <div className={cn(serviceHome && "xl:col-span-2")}>
                      <ManageTillsHubCard
                        compact
                        branches={branches}
                        branchId={branchId}
                        initiallyOpen={manageTillsInitiallyOpen}
                      />
                    </div>
                  ) : null}
                  {canAddSupplies && !serviceHome ? (
                    <AddSuppliesCard
                      onStart={openStartSupply}
                      onPickRecent={onPickRecentSupplySupplier}
                      seedSuppliers={deliverySeedSuppliers}
                    />
                  ) : null}
                </div>
              ) : salesEmpty ? (
                <BusinessHubEmptyState
                  period={period}
                  showStorefrontLink={canManageBusinessSettings && shopEnabled}
                  showThemeLink={canManageBusinessSettings && shopEnabled}
                  showUsersLink={canListUsers}
                  storefrontEnabled={Boolean(business?.storefront?.enabled)}
                  food={foodOnly ? { tables: foodTables, canManageMenu } : null}
                />
              ) : null}

              {shopNotReady ? null : (
                <div className="flex flex-col gap-6">
                  {/* Phone and tablet have no right rail, so the list stays here.
                      On the desk it is the first block of that rail. */}
                  {showAttention ? (
                    showCleanRail ? (
                      <div className="xl:hidden">{renderAttention()}</div>
                    ) : (
                      renderAttention()
                    )
                  ) : null}

                  {/* The money board: revenue headline + shape, how it arrived,
                      the supporting numbers, then the profit actions. */}
                  {salesEmpty ? null : (
                    <HubMoneyHero
                      items={hubKpis}
                      periodLabel={isToday ? "Today" : "This week"}
                      chartPoints={chartPoints}
                      chartAriaLabel={chartAriaLabel}
                      headlineValue={revenue}
                      pace={isToday ? pace : null}
                      loadDay={
                        canViewSalesIntelligence ? loadDayDrill : undefined
                      }
                      shopName={
                        business?.branding?.displayName?.trim() ||
                        business?.name?.trim() ||
                        ""
                      }
                      tender={
                        tenderTotals ? { ...tenderTotals, format: money } : null
                      }
                      links={heroLinks}
                    />
                  )}

                  {canAddSupplies ? (
                    <AddSuppliesCard
                      compact
                      onStart={openStartSupply}
                      onPickRecent={onPickRecentSupplySupplier}
                      seedSuppliers={deliverySeedSuppliers}
                    />
                  ) : null}

                  {/* Quick actions — jobs the bottom tabs don't cover (the desk
                      rail shows the wider shortcut board). The rail copy is the
                      same board on xl+, so mount each only where it shows. */}
                  <ChromeSlot slot={["phone", "tablet"]}>
                    <div className="xl:hidden">
                      <HubQuickActions
                        links={shortcutLinks}
                        limit={HUB_SHORTCUT_LIMIT}
                        title="Shortcuts"
                        footer={reportsLink}
                      />
                    </div>
                  </ChromeSlot>

                  {/* 5 — Open work (phone: column tabs; sm+: multi-column grid) */}
                  {(canViewSupplyBills &&
                    !(salesEmpty && todaySupplies.length === 0)) ||
                  (canViewCreditTabs &&
                    !(salesEmpty && openCreditTabs.length === 0)) ||
                  (canShowWebOrders &&
                    !(salesEmpty && openWebOrders.length === 0)) ? (
                    <OpenWorkBoard
                      columns={[
                        ...(canViewSupplyBills &&
                        !(salesEmpty && todaySupplies.length === 0)
                          ? [
                              {
                                id: "supply",
                                label: "Supply",
                                meta: (() => {
                                  const summary =
                                    summarizeSupplyRows(todaySupplies);
                                  return summary.count > 0
                                    ? `${summary.count}`
                                    : "None";
                                })(),
                                panel: (
                                  <SupplyBillsRail
                                    bills={todaySupplies}
                                    currency={currency}
                                    justUpdated={supplyJustUpdated}
                                    onPayBill={
                                      canOpenSupplyPay
                                        ? openSupplyPay
                                        : undefined
                                    }
                                    onInspect={openSupplyHistory}
                                  />
                                ),
                              },
                            ]
                          : []),
                        ...(canViewCreditTabs &&
                        !(salesEmpty && openCreditTabs.length === 0)
                          ? [
                              {
                                id: "credit",
                                label: "Credit",
                                meta:
                                  openCreditTabs.length > 0
                                    ? `${openCreditTabs.length}`
                                    : "None",
                                panel: (
                                  <CreditTabsRail
                                    tabs={openCreditTabs}
                                    currency={currency}
                                    justUpdated={creditJustUpdated}
                                    onPayTab={
                                      canOpenCreditPay
                                        ? openCreditPay
                                        : undefined
                                    }
                                    onInspect={openCreditHistory}
                                    paidTotal={
                                      creditActivity?.totalPaid ?? null
                                    }
                                    paidCount={
                                      creditActivity?.paymentCount ?? null
                                    }
                                    paidPeriodLabel={
                                      isToday ? "today" : "this week"
                                    }
                                  />
                                ),
                              },
                            ]
                          : []),
                        ...(canShowWebOrders &&
                        !(salesEmpty && openWebOrders.length === 0)
                          ? [
                              {
                                id: "web",
                                label: "Web",
                                meta:
                                  openWebOrders.length > 0
                                    ? `${openWebOrders.length}`
                                    : "None",
                                panel: (
                                  <WebOrdersRail
                                    orders={openWebOrders}
                                    currency={currency}
                                    justUpdated={webOrdersJustUpdated}
                                    onInspect={openShopperHistory}
                                  />
                                ),
                                className: "sm:col-span-2",
                              },
                            ]
                          : []),
                      ]}
                    />
                  ) : null}

                  {/* 5 — Floor tape: the last ticks, one thumb away. The desk
                      reads the same tape in the lane rail beside this column. */}
                  {showTillStage && !galleryOpen ? (
                    <ChromeSlot slot={["phone", "tablet"]}>
                      <section className="space-y-1.5 xl:hidden">
                        <HubSectionLabel
                          title="Floor tape"
                          meta={
                            recentTicks.length > 0
                              ? `${recentTicks.length} recent`
                              : isToday
                                ? "Today"
                                : "This week"
                          }
                          className="px-0.5"
                        />
                        <FloorTapeDrawer
                          lanes={tickLanes}
                          currency={currency}
                          justUpdated={justUpdated}
                          dualLanes={dualLanes}
                        />
                      </section>
                    </ChromeSlot>
                  ) : null}

                  {/* 6 — Stock: the checks, then what is actually moving */}
                  {stockItems.length > 0 || showMovers ? (
                    <section className="space-y-1.5">
                      <HubSectionLabel
                        title="Stock"
                        meta={
                          stockItems.length > 0
                            ? `${stockItems.length} checks`
                            : undefined
                        }
                        className="px-0.5"
                      />
                      <div
                        className={cn(
                          "grid gap-2.5",
                          stockItems.length > 0 &&
                            showMovers &&
                            "lg:grid-cols-[1.4fr_0.6fr] lg:items-start",
                        )}
                      >
                        <StockHealthPanel items={stockItems} />
                        {showMovers ? (
                          <TopMoversPanel movers={topMovers} />
                        ) : null}
                      </div>
                    </section>
                  ) : null}
                </div>
              )}
            </div>

            {showCleanRail ? (
              <aside className="flex min-w-0 flex-col gap-6">
                {showAttention ? (
                  <div className="hidden xl:block">{renderAttention()}</div>
                ) : null}
                {/* Desk-only rail content — the phone column already shows its
                    own quick actions and floor tape, so keep these unmounted. */}
                <ChromeSlot slot="desktop">
                  <div className="hidden xl:flex xl:flex-col xl:gap-6">
                    {showTillStage
                      ? tickLanes.map((lane, index) => (
                          <RecentTicksRail
                            key={lane.key}
                            ticks={lane.ticks}
                            drawouts={lane.drawouts}
                            currency={currency}
                            justUpdated={justUpdated && index === 0}
                            title={index === 0 ? "Live activity" : lane.title}
                            subtitle={lane.subtitle}
                            showCashier={lane.showCashier}
                            accent={lane.accent}
                            fillViewport={false}
                            className="max-h-[min(24rem,46dvh)]"
                          />
                        ))
                      : null}
                    <HubQuickActions
                      links={shortcutLinks}
                      limit={HUB_SHORTCUT_LIMIT}
                      title="Shortcuts"
                      footer={reportsLink}
                    />
                  </div>
                </ChromeSlot>

                {/* Setup & utilities — one grouped panel on every screen, so
                    payments, float and tills read as one settled block. */}
                {showSetupPanel ? (
                  <section className="space-y-1.5">
                    <HubSectionLabel
                      title="Shop setup"
                      meta="Payments · float · tills"
                      className="px-0.5"
                    />
                    <div
                      className={cn(
                        "flex flex-col gap-px overflow-hidden rounded-[2px] border",
                        "border-[color-mix(in_srgb,var(--order-ink,#15231f)_7%,transparent)]",
                        "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)]",
                        "shadow-[0_1px_2px_rgba(16,24,40,0.05)]",
                        "[&_[data-hub-card]]:rounded-none",
                      )}
                    >
                      {canShowPaymentMethod ? (
                        <div className="min-w-0 bg-white">
                          <ReceiveMpesaSetupCard
                            rail
                            ownerPhone={me?.phone}
                            countryCode={business?.countryCode}
                            permissions={me?.permissions}
                          />
                        </div>
                      ) : null}
                      {canShowAirtime ? (
                        <div className="min-w-0 bg-white">
                          <AirtimeFloatHubCard
                            rail
                            ownerPhone={me?.phone}
                            permissions={me?.permissions}
                          />
                        </div>
                      ) : null}
                      {canManageBusinessSettings ? (
                        <div className="min-w-0 bg-white">
                          <ManageTillsHubCard
                            rail
                            branches={branches}
                            branchId={branchId}
                            initiallyOpen={manageTillsInitiallyOpen}
                          />
                        </div>
                      ) : null}
                    </div>
                  </section>
                ) : null}
              </aside>
            ) : null}
          </div>
        </div>
      </div>

      {showTillStage ? (
        <CashierTillDrawer
          open={galleryOpen}
          cashiers={selectedCashiers}
          ticks={recentTicks}
          drawouts={recentDrawouts}
          currency={currency}
          justUpdated={justUpdated}
          onClose={() => setSelectedCashiers((prev) => prev.slice(0, 2))}
          onRemoveCashier={(name) =>
            setSelectedCashiers((prev) => prev.filter((n) => n !== name))
          }
        />
      ) : null}

      {canAddSupplies ? (
        <>
          <StartSupplySheet
            open={startSupplyOpen}
            onOpenChange={setStartSupplyOpen}
            onPick={onPickSupplySupplier}
            seedSuppliers={deliverySeedSuppliers}
            canAddSupplier={canAddSupplier}
          />
          <NewSupplyDrawer
            open={newSupplyOpen}
            onOpenChange={(open) => {
              setNewSupplyOpen(open);
              if (!open) setNewSupplySupplier(null);
            }}
            initialSupplier={newSupplySupplier}
            title="Add supplies"
            description="Step 2 of 2 · Count what arrived and what it cost. Stock goes up when you tap Add to stock."
            onPosted={() => {
              setSupplyJustUpdated(true);
              if (supplyJustUpdatedTimer.current) {
                clearTimeout(supplyJustUpdatedTimer.current);
              }
              supplyJustUpdatedTimer.current = setTimeout(() => {
                setSupplyJustUpdated(false);
              }, 2400);
              void load();
            }}
          />
        </>
      ) : null}

      {canOpenSupplyPay ? (
        <PaySupplyDrawer
          open={payBillOpen}
          onOpenChange={(open) => {
            setPayBillOpen(open);
            if (!open) setPayBillRow(null);
          }}
          row={payBillRow}
          onPaid={() => {
            void load();
          }}
        />
      ) : null}

      {canOpenCreditPay ? (
        <MarkPaidDialog
          open={payCreditOpen}
          onOpenChange={(open) => {
            setPayCreditOpen(open);
            if (!open) setPayCreditTab(null);
          }}
          customer={payCreditTab}
          onPaid={() => {
            markCreditLiveEvent();
            void load();
          }}
        />
      ) : null}

      <HubHistoryDrawer
        target={historyTarget}
        currency={currency}
        onOpenChange={(next) => {
          if (!next) setHistoryTarget(null);
        }}
      />

      {canViewSalesIntelligence ? (
        <MarginLeaksDrawer
          open={marginLeaksOpen}
          onOpenChange={setMarginLeaksOpen}
          from={hubPeriodRange.from}
          to={hubPeriodRange.to}
          branchId={branchId || null}
          itemTypeId={itemTypeId || null}
          grossProfit={grossProfit}
          periodLabel={hubPeriodLabel}
        />
      ) : null}

      {canReadFinanceReports || canWriteFinanceExpenses ? (
        <ProfitPocketDrawer
          open={profitPocketOpen}
          onOpenChange={setProfitPocketOpen}
          from={hubPeriodRange.from}
          to={hubPeriodRange.to}
          branchId={branchId || null}
          periodLabel={hubPeriodLabel}
          onPocketed={() => {
            void load();
          }}
        />
      ) : null}
    </BusinessPageLayout>
  );
}
