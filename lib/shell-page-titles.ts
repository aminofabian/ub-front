import { APP_ROUTES } from "@/lib/config";

/** Friendly large-title label for the tablet app header from the current path. */
export function shellPageTitle(pathname: string): string {
  const path = pathname.split("?")[0] ?? pathname;

  const exact: Record<string, string> = {
    [APP_ROUTES.overview]: "Overview",
    [APP_ROUTES.businessSettings]: "Settings",
    [APP_ROUTES.businessLogs]: "Shop diary",
    [APP_ROUTES.businessConfiguration]: "How the shop runs",
    [APP_ROUTES.products]: "Products",
    [APP_ROUTES.itemTypes]: "Departments",
    [APP_ROUTES.categories]: "Categories",
    [APP_ROUTES.suppliers]: "Suppliers",
    [APP_ROUTES.findSuppliers]: "Find suppliers",
    [APP_ROUTES.marketplace]: "Find suppliers",
    [APP_ROUTES.creditsOnTab]: "On tab",
    [APP_ROUTES.customers]: "Customers",
    [APP_ROUTES.customerSegments]: "Segments",
    [APP_ROUTES.customerPhones]: "Phone numbers",
    [APP_ROUTES.customerSms]: "SMS",
    [APP_ROUTES.creditsPaymentClaims]: "They say they paid",
    [APP_ROUTES.inventoryStock]: "Home",
    [APP_ROUTES.inventoryRestock]: "Restock brief",
    [APP_ROUTES.inventoryRestockCorrections]: "Count corrections",
    [APP_ROUTES.inventoryValuation]: "What stock is worth",
    [APP_ROUTES.inventoryTransfers]: "Move between shops",
    [APP_ROUTES.inventoryStockTake]: "Full count",
    [APP_ROUTES.inventoryStockTakeBatches]: "Count in batches",
    [APP_ROUTES.inventoryStockTakeDailyAudit]: "Daily audit",
    [APP_ROUTES.inventoryStockTakeDailyAuditReview]: "Count review",
    [APP_ROUTES.inventoryStockTakeInvestigations]: "Odd counts",
    [APP_ROUTES.inventoryStockTakeRestock]: "What to buy",
    [APP_ROUTES.inventoryStockTakeRestockOrders]: "Restock orders",
    [APP_ROUTES.inventoryOrderPad]: "Shopping list",
    [APP_ROUTES.inventorySupplyBatches]: "Stock batches",
    [APP_ROUTES.inventorySupplyBatchPulse]: "Batch pulse",
    [APP_ROUTES.inventoryOrderRun]: "Order run",
    [APP_ROUTES.inventoryCostIssues]: "Selling too cheap",
    [APP_ROUTES.purchasingAddSupplies]: "Deliveries & bills",
    [APP_ROUTES.order]: "Purchase orders",
    [APP_ROUTES.orderNew]: "New purchase order",
    [APP_ROUTES.orderReceive]: "Receive delivery",
    [APP_ROUTES.purchasingIntelligence]: "Compare suppliers",
    [APP_ROUTES.purchasingApAging]: "Bills to pay",
    [APP_ROUTES.purchasingRecordPayment]: "Money paid ahead",
    [APP_ROUTES.pricing]: "Pricing",
    [APP_ROUTES.discounts]: "Discounts",
    [APP_ROUTES.shifts]: "Shifts",
    [APP_ROUTES.drawerOpens]: "Drawer log",
    [APP_ROUTES.sales]: "Sales",
    [APP_ROUTES.salesBestSellers]: "Best sellers",
    [APP_ROUTES.salesByHour]: "By the hour",
    [APP_ROUTES.salesTransactions]: "Receipts",
    [APP_ROUTES.salesReports]: "Sales reports",
    [APP_ROUTES.salesQuick]: "Quick sale",
    [APP_ROUTES.cashier]: "Sell",
    [APP_ROUTES.butcher]: "Butcher",
    [APP_ROUTES.butcherProducts]: "Products",
    [APP_ROUTES.butcherAnalytics]: "Analytics",
    [APP_ROUTES.butcherSuppliers]: "Suppliers",
    [APP_ROUTES.clerk]: "Clerk",
    [APP_ROUTES.clerkInvoices]: "Clerk invoices",
    [APP_ROUTES.analytics]: "Trends",
    [APP_ROUTES.analyticsActivity]: "Item activity",
    [APP_ROUTES.analyticsCustomers]: "Online shoppers",
    [APP_ROUTES.store]: "Store",
    [APP_ROUTES.pharmacy]: "Pharmacy",
    [APP_ROUTES.business]: "Today",
    [APP_ROUTES.businessBranding]: "Branding",
    [APP_ROUTES.businessThemes]: "Themes",
    [APP_ROUTES.businessMobile]: "Store app",
    [APP_ROUTES.businessIntegrationsPickupMtaani]: "Pickup Mtaani",
    [APP_ROUTES.integrationsEasyTax]: "Tax (eTIMS)",
    [APP_ROUTES.users]: "Staff",
    [APP_ROUTES.branches]: "Branches",
    [APP_ROUTES.paymentsSettings]: "How you get paid",
    [APP_ROUTES.paymentsDayLedger]: "Takings",
    [APP_ROUTES.fixedCosts]: "Fixed costs",
    [APP_ROUTES.expenses]: "Expenses & profit",
    [APP_ROUTES.profitPocketing]: "Pocketing",
    [APP_ROUTES.taxVat]: "VAT report",
    [APP_ROUTES.paymentsKioskPay]: "Kiosk Pay",
    [APP_ROUTES.airtime]: "Airtime",
    [APP_ROUTES.onlineAirtime]: "Online airtime",
    [APP_ROUTES.desktopSettings]: "Desktop",
  };

  if (exact[path]) return exact[path];

  if (path.startsWith(APP_ROUTES.products)) return "Products";
  if (path.startsWith("/inventory")) return "Stock";
  if (
    path.startsWith("/purchasing") ||
    path.startsWith(APP_ROUTES.purchasingAddSupplies)
  )
    return "Buying";
  if (path.startsWith(APP_ROUTES.sales)) return "Sales";
  if (path.startsWith(APP_ROUTES.business)) return "Business";
  if (path.startsWith(APP_ROUTES.clerk) || path.startsWith("/grocery")) {
    return "Clerk";
  }
  if (path.startsWith(APP_ROUTES.butcher)) return "Butcher";
  if (path === APP_ROUTES.creditsOnTab) return "On tab";
  if (path.startsWith("/credits")) return "Credit";
  if (path === APP_ROUTES.customerPhones || path.startsWith(`${APP_ROUTES.customerPhones}/`))
    return "Customer phones";
  if (path === APP_ROUTES.customerSegments) return "Segments";
  if (path === APP_ROUTES.customerSms) return "SMS";
  if (/^\/customers\/[^/]+$/.test(path)) return "Customer profile";
  if (path.startsWith(APP_ROUTES.customers)) return "Customers";

  const segment = path.split("/").filter(Boolean).pop();
  if (!segment) return "Home";
  return segment
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
