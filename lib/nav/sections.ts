import {
  BedDouble,
  Bus,
  Globe,
  IdCard,
  LayoutDashboard,
  Package,
  Pill,
  ScanLine,
  Scissors,
  Settings2,
  ShoppingBag,
  Stethoscope,
  Truck,
  UserRound,
  Users,
  UtensilsCrossed,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

import { BUTCHER_POS_FEATURE_FLAG } from "@/lib/butcher-feature";
import { APP_ROUTES } from "@/lib/config";
import type { TabGroupId } from "@/lib/nav/tab-groups";

/**
 * The dashboard's sections and the pages in each: the one list the laptop sidebar, the phone More
 * sheet and the hub's menus are built from. Who sees which page is decided in app-shell
 * (isNavItemVisible) and the food / service / wholesale trims; this file only says where a page
 * lives and what it is called. See docs/scopes/BUSINESS_HUB_REORGANISATION_SCOPE.md.
 */

/** The storefront half of the Settings page; the page opens that section from ?section=. */
export const STOREFRONT_SETTINGS_HREF = `${APP_ROUTES.businessSettings}?section=storefront`;
/** Tills are registered from a drawer on Today; this opens it. */
export const MANAGE_TILLS_HREF = `${APP_ROUTES.business}?manageTills=1`;

export type NavItem = {
  href: string;
  label: string;
  /** Submenu section label — items with the same group render under one heading. */
  group?: string;
  /** Tenant feature flag the item depends on. Item is hidden when the flag exists and is false. */
  featureFlag?: string;
  /** Consecutive items in this group render as a vertical step flow with arrows. */
  flow?: boolean;
  /** The page is one of a family shown as a single sidebar entry with a shared tab strip. */
  tabs?: TabGroupId;
};

export type NavSection = {
  id: string;
  title: string;
  shortLabel: string;
  blurb: string;
  hidePanelHeading?: boolean;
  icon: LucideIcon;
  /** Default route when tapping the section in the icon rail. */
  entryHref: string;
  items: readonly NavItem[];
};

export const NAV_SECTIONS: readonly NavSection[] = [
  // Order follows the shop's day: Today; the business type's own work (lead sections); the till,
  // sales and money; the goods (products, stock, buying); growing the shop (customers, online);
  // then people and setup, pinned to the foot of the rail. One page lives in one section.
  // See docs/scopes/BUSINESS_HUB_REORGANISATION_SCOPE.md §5.
  {
    id: "overview",
    title: "Today",
    shortLabel: "Today",
    blurb: "How the shop is doing today",
    icon: LayoutDashboard,
    entryHref: APP_ROUTES.business,
    items: [{ href: APP_ROUTES.business, label: "Today" }],
  },
  // A supplier's shop only (see isNavItemVisible): for every other shop both items are hidden, so the
  // section is dropped. The places inside the trade desk (Today, Orders, Buyers and money, Shops you
  // supply) are its own line of navigation, so the rail carries one way in.
  {
    id: "supplier",
    title: "Wholesale",
    shortLabel: "Trade",
    blurb: "Orders, buyers and the shops you supply",
    icon: Truck,
    entryHref: APP_ROUTES.storefrontTradeOrders,
    items: [
      // One page with ?view= places, like Clinic. See isNavItemVisible and itemIsActive.
      { href: APP_ROUTES.storefrontTradeOrders, label: "Today" },
      { href: `${APP_ROUTES.storefrontTradeOrders}?view=orders`, label: "Orders" },
      { href: `${APP_ROUTES.storefrontTradeOrders}?view=money`, label: "Buyers and money" },
      { href: `${APP_ROUTES.storefrontTradeOrders}?view=shops`, label: "Shops you supply" },
      { href: APP_ROUTES.storefrontSupplierPage, label: "Your page" },
    ],
  },
  {
    // Service businesses only (kinyozi, salon, spa) — see isNavItemVisible.
    id: "services",
    title: "Services",
    shortLabel: "Services",
    blurb: "What you offer and what your team earns",
    icon: Scissors,
    entryHref: APP_ROUTES.services,
    items: [
      { href: APP_ROUTES.servicesFloor, label: "Floor" },
      { href: APP_ROUTES.servicesAppointments, label: "Bookings" },
      { href: APP_ROUTES.servicesCalendar, label: "Calendar" },
      { href: APP_ROUTES.servicesSell, label: "Ring a service" },
      { href: APP_ROUTES.services, label: "Services" },
      { href: APP_ROUTES.myEarnings, label: "My earnings" },
    ],
  },
  {
    // Food businesses only (restaurant, café, fast food, bar) — see isNavItemVisible.
    id: "restaurant",
    title: "Restaurant",
    shortLabel: "Restaurant",
    blurb: "Orders, the kitchen and your menu",
    icon: UtensilsCrossed,
    entryHref: APP_ROUTES.restaurantCounter,
    items: [
      { href: APP_ROUTES.restaurantFloor, label: "Floor" },
      { href: APP_ROUTES.restaurantCounter, label: "Counter" },
      { href: APP_ROUTES.restaurantKitchen, label: "Kitchen" },
      { href: APP_ROUTES.restaurantMenu, label: "Menu" },
      { href: APP_ROUTES.restaurantPantry, label: "Pantry" },
      { href: APP_ROUTES.restaurantReports, label: "Menu sales" },
    ],
  },
  {
    // Lodging businesses only (a guest house, or a bar with rooms above it) — see isNavItemVisible.
    id: "front-desk",
    title: "Front desk",
    shortLabel: "Rooms",
    blurb: "Who's in, arriving, leaving",
    icon: BedDouble,
    entryHref: APP_ROUTES.rooms,
    items: [{ href: APP_ROUTES.rooms, label: "Front desk" }],
  },
  {
    id: "pharmacy",
    title: "Pharmacy",
    shortLabel: "Pharmacy",
    blurb: "Medicines, stock safety and the dispensing log",
    icon: Pill,
    entryHref: APP_ROUTES.pharmacy,
    // One page with sections: each item opens a section with ?tab=. See isNavItemVisible for
    // who sees which, and itemIsActive for how the bare path stays the overview only.
    // Labels match the tabs on the page.
    items: [
      { href: APP_ROUTES.pharmacy, label: "Overview" },
      { href: `${APP_ROUTES.pharmacy}?tab=medicines`, label: "Medicines" },
      { href: `${APP_ROUTES.pharmacy}?tab=stock`, label: "Stock safety", group: "Stock" },
      { href: `${APP_ROUTES.pharmacy}?tab=recall`, label: "Recall", group: "Stock" },
      { href: `${APP_ROUTES.pharmacy}?tab=ordering`, label: "Ordering", group: "Stock" },
      { href: `${APP_ROUTES.pharmacy}?tab=dispensing`, label: "Dispensing log", group: "Dispensing" },
      { href: `${APP_ROUTES.pharmacy}?tab=patients`, label: "Patients", group: "Dispensing" },
      { href: `${APP_ROUTES.pharmacy}?tab=followups`, label: "Follow-ups", group: "Dispensing" },
      { href: `${APP_ROUTES.pharmacy}?tab=register`, label: "Controlled register", group: "Dispensing" },
      { href: `${APP_ROUTES.pharmacy}?tab=compliance`, label: "Compliance", group: "Records" },
      { href: `${APP_ROUTES.pharmacy}?tab=claims`, label: "Scheme claims", group: "Records" },
      { href: `${APP_ROUTES.pharmacy}?tab=settings`, label: "Settings" },
    ],
  },
  {
    id: "clinic",
    title: "Clinic",
    shortLabel: "Clinic",
    blurb: "Today's visits, bookings and the clinic's services",
    icon: Stethoscope,
    entryHref: APP_ROUTES.clinic,
    // One page with ?tab= sections, like Pharmacy. See isNavItemVisible and itemIsActive.
    items: [
      { href: APP_ROUTES.clinic, label: "Today" },
      { href: `${APP_ROUTES.clinic}?tab=appointments`, label: "Appointments" },
      { href: `${APP_ROUTES.clinic}?tab=services`, label: "Services" },
      { href: `${APP_ROUTES.clinic}?tab=takings`, label: "Takings" },
      { href: `${APP_ROUTES.clinic}?tab=settings`, label: "Settings" },
    ],
  },
  {
    // Transport businesses only — see isNavItemVisible. Five pages, no shelf.
    id: "transport",
    title: "Transport",
    shortLabel: "Transport",
    blurb: "Vehicles, routes, trips and the day's collections",
    icon: Bus,
    entryHref: APP_ROUTES.transportFleet,
    items: [
      { href: APP_ROUTES.transportFleet, label: "Fleet" },
      { href: APP_ROUTES.transportRoutes, label: "Routes" },
      { href: APP_ROUTES.transportTrips, label: "Trips" },
      { href: APP_ROUTES.transportCollections, label: "Collections" },
      { href: APP_ROUTES.transportReports, label: "Reports" },
    ],
  },
  {
    // The counter: the tills, the cash drawer, and sales still waiting to be finished.
    id: "ops",
    title: "Till",
    shortLabel: "Till",
    blurb: "Tills, shifts and the cash drawer",
    icon: ScanLine,
    entryHref: APP_ROUTES.shifts,
    items: [
      { href: APP_ROUTES.cashier, label: "Sell", group: "Counters" },
      { href: APP_ROUTES.salesQuick, label: "Quick sale", group: "Counters" },
      { href: APP_ROUTES.grocery, label: "Clerk", group: "Counters" },
      { href: APP_ROUTES.groceryInvoices, label: "Clerk invoices", group: "Counters" },
      {
        href: APP_ROUTES.butcher,
        label: "Butcher counter",
        featureFlag: BUTCHER_POS_FEATURE_FLAG,
        group: "Counters",
      },
      { href: APP_ROUTES.shifts, label: "Shifts", group: "The drawer" },
      { href: APP_ROUTES.drawerOpens, label: "Drawer log", group: "The drawer" },
      {
        href: APP_ROUTES.salesPendingCarts,
        label: "Unfinished sales",
        featureFlag: "pos_drafts.ui_visible",
        group: "Waiting",
      },
    ],
  },
  {
    id: "sales",
    title: "Sales",
    shortLabel: "Sales",
    blurb: "What you sold, receipts and reports",
    icon: ShoppingBag,
    entryHref: APP_ROUTES.sales,
    items: [
      { href: APP_ROUTES.sales, label: "Sales", group: "Sales" },
      {
        href: APP_ROUTES.salesBestSellers,
        label: "Best sellers",
        group: "Sales",
      },
      { href: APP_ROUTES.salesTransactions, label: "Receipts", group: "Sales" },
      { href: APP_ROUTES.salesByHour, label: "By the hour", group: "Sales" },
      { href: APP_ROUTES.analytics, label: "Trends", group: "Reports" },
      { href: APP_ROUTES.salesReports, label: "Sales by category", group: "Reports" },
      { href: APP_ROUTES.analyticsActivity, label: "Item activity", group: "Reports" },
    ],
  },
  {
    // Money coming in (takings, and what customers owe), going out, and the shop's wallet.
    // Supplier bills stay in Buying, where they are paid.
    id: "payments",
    title: "Money",
    shortLabel: "Money",
    blurb: "Takings, who owes you, costs and profit",
    icon: Wallet,
    entryHref: APP_ROUTES.paymentsDayLedger,
    items: [
      { href: APP_ROUTES.paymentsDayLedger, label: "Takings", group: "Coming in" },
      { href: APP_ROUTES.creditsOnTab, label: "On tab", group: "Coming in" },
      { href: APP_ROUTES.creditsPaymentClaims, label: "They say they paid", group: "Coming in" },
      { href: APP_ROUTES.expenses, label: "Expenses & profit", group: "Going out" },
      { href: APP_ROUTES.fixedCosts, label: "Fixed costs", group: "Going out" },
      { href: APP_ROUTES.profitPocketing, label: "Pocketing calendar", group: "Going out" },
      { href: APP_ROUTES.taxVat, label: "VAT report", group: "Going out" },
      { href: APP_ROUTES.paymentsKioskPay, label: "Kiosk Pay", group: "Wallet" },
      { href: APP_ROUTES.airtime, label: "Airtime", group: "Wallet" },
      { href: APP_ROUTES.onlineAirtime, label: "Online airtime", group: "Wallet" },
    ],
  },
  {
    id: "catalog",
    title: "Products",
    shortLabel: "Products",
    blurb: "What you sell, how it's grouped, and its prices",
    icon: Package,
    entryHref: APP_ROUTES.products,
    items: [
      { href: APP_ROUTES.products, label: "Products", group: "Catalogue" },
      { href: APP_ROUTES.itemTypes, label: "Departments", group: "Catalogue", tabs: "grouping" },
      { href: APP_ROUTES.categories, label: "Categories", group: "Catalogue", tabs: "grouping" },
      { href: APP_ROUTES.aisles, label: "Shelf zones", group: "Catalogue", tabs: "grouping" },
      { href: APP_ROUTES.pricing, label: "Shelf prices", group: "Pricing" },
      { href: APP_ROUTES.discounts, label: "Discounts", group: "Pricing" },
      { href: APP_ROUTES.promoCampaigns, label: "Promotions", group: "Pricing" },
      { href: APP_ROUTES.inventoryCostIssues, label: "Selling too cheap", group: "Pricing" },
      { href: APP_ROUTES.priceTags, label: "Price tags", group: "Labels" },
      { href: APP_ROUTES.barcodes, label: "Barcodes", group: "Labels" },
    ],
  },
  {
    id: "inventory",
    title: "Stock",
    shortLabel: "Stock",
    blurb: "What's on the shelf, counts, and what to restock",
    icon: Warehouse,
    entryHref: APP_ROUTES.inventoryStock,
    items: [
      { href: APP_ROUTES.inventoryStock, label: "Stock levels", group: "On the shelf" },
      { href: APP_ROUTES.inventorySupplyBatches, label: "Batches & expiry", group: "On the shelf" },
      { href: APP_ROUTES.store, label: "Store room", group: "On the shelf" },
      { href: APP_ROUTES.inventoryMissingBarcodes, label: "No barcode", group: "On the shelf" },
      { href: APP_ROUTES.inventoryMissingImages, label: "No picture", group: "On the shelf" },
      { href: APP_ROUTES.inventoryStockTakeBatches, label: "Count in batches", group: "Counting and restocking", tabs: "counts" },
      { href: APP_ROUTES.inventoryStockTakeDailyAudit, label: "Daily audit", group: "Counting and restocking", tabs: "counts" },
      { href: APP_ROUTES.inventoryStockTakeDailyAuditReview, label: "Count review", group: "Counting and restocking", tabs: "counts" },
      { href: APP_ROUTES.inventoryStockTakeInvestigations, label: "Odd counts", group: "Counting and restocking", tabs: "counts" },
      { href: APP_ROUTES.inventoryStockTakeReconciliation, label: "Fix the count", group: "Counting and restocking", tabs: "counts" },
      { href: APP_ROUTES.inventoryStockTake, label: "Full count", group: "Counting and restocking", tabs: "counts" },
      { href: APP_ROUTES.inventoryRestock, label: "Restock brief", group: "Counting and restocking", tabs: "restock" },
      { href: APP_ROUTES.inventoryStockTakeRestock, label: "What to buy", group: "Counting and restocking", tabs: "restock" },
      { href: APP_ROUTES.inventoryOrderPad, label: "Shopping list", group: "Counting and restocking", tabs: "restock" },
      { href: APP_ROUTES.inventoryValuation, label: "Stock value", group: "Worth" },
      { href: APP_ROUTES.inventoryTransfers, label: "Move between branches", group: "Worth" },
    ],
  },
  {
    id: "procurement",
    title: "Buying",
    shortLabel: "Buying",
    blurb: "Suppliers → orders → receive → bills",
    icon: Truck,
    entryHref: APP_ROUTES.order,
    items: [
      { href: APP_ROUTES.suppliers, label: "Suppliers", group: "Buying", flow: true },
      { href: APP_ROUTES.order, label: "Purchase orders", group: "Buying", flow: true },
      { href: APP_ROUTES.orderReceive, label: "Receive delivery", group: "Buying", flow: true },
      { href: APP_ROUTES.purchasingAddSupplies, label: "Deliveries & bills", group: "Buying", flow: true },
      { href: APP_ROUTES.findSuppliers, label: "Find suppliers", group: "Suppliers" },
      { href: APP_ROUTES.purchasingIntelligence, label: "Compare suppliers", group: "Suppliers" },
      // Orders a connected supplier sent this shop to confirm (ADR 0041).
      { href: APP_ROUTES.purchasingTradeOrders, label: "Orders from suppliers", group: "Suppliers" },
      {
        href: APP_ROUTES.butcherSuppliers,
        label: "Butcher suppliers",
        featureFlag: BUTCHER_POS_FEATURE_FLAG,
        group: "Suppliers",
      },
      { href: APP_ROUTES.purchasingApAging, label: "Bills to pay", group: "Payments" },
      { href: APP_ROUTES.purchasingRecordPayment, label: "Money paid ahead", group: "Payments" },
      { href: APP_ROUTES.purchasingSpend, label: "What you spent", group: "Payments" },
    ],
  },
  {
    // The people who buy from the shop, and every way of talking to them.
    id: "customers",
    title: "Customers",
    shortLabel: "Customers",
    blurb: "Who shops with you, and how you reach them",
    icon: Users,
    entryHref: APP_ROUTES.customers,
    items: [
      { href: APP_ROUTES.customers, label: "Customers", group: "People" },
      { href: APP_ROUTES.customerSegments, label: "Segments", group: "People" },
      { href: APP_ROUTES.analyticsCustomers, label: "Online shoppers", group: "People" },
      { href: APP_ROUTES.customerPhones, label: "Phone numbers", group: "People" },
      { href: APP_ROUTES.inbox, label: "WhatsApp inbox", group: "Reach them" },
      { href: APP_ROUTES.inboxBroadcasts, label: "Broadcasts", group: "Reach them" },
      { href: APP_ROUTES.inboxAutomations, label: "Automations", group: "Reach them" },
      { href: APP_ROUTES.inboxSettings, label: "WhatsApp settings", group: "Reach them" },
      { href: APP_ROUTES.customerSms, label: "SMS", group: "Reach them" },
      { href: APP_ROUTES.customerEmailCampaigns, label: "Email campaigns", group: "Reach them" },
    ],
  },
  {
    // The shop's window on the web: orders placed there, how it looks, where it lives.
    id: "online",
    title: "Online shop",
    shortLabel: "Online",
    blurb: "Online orders, how the shop looks, its web address",
    icon: Globe,
    entryHref: APP_ROUTES.storefrontWebOrders,
    items: [
      { href: APP_ROUTES.storefrontWebOrders, label: "Online orders", featureFlag: "shop" },
      { href: STOREFRONT_SETTINGS_HREF, label: "Storefront" },
      { href: APP_ROUTES.businessBranding, label: "Branding" },
      { href: APP_ROUTES.businessThemes, label: "Themes" },
      { href: APP_ROUTES.businessMobile, label: "Store app" },
      { href: APP_ROUTES.businessDomains, label: "Domains" },
      { href: APP_ROUTES.messages, label: "Shop messages" },
    ],
  },
  {
    id: "people",
    title: "People",
    shortLabel: "People",
    blurb: "Staff, branches, tills and pay",
    icon: IdCard,
    entryHref: APP_ROUTES.users,
    items: [
      { href: APP_ROUTES.users, label: "Staff" },
      { href: APP_ROUTES.branches, label: "Branches" },
      { href: MANAGE_TILLS_HREF, label: "Tills" },
      { href: APP_ROUTES.payroll, label: "Payroll" },
      { href: APP_ROUTES.commissions, label: "Commissions" },
      { href: APP_ROUTES.businessLogs, label: "Shop diary" },
    ],
  },
  {
    id: "org",
    title: "Setup",
    shortLabel: "Setup",
    blurb: "Your shop's profile, how it runs, and connections",
    hidePanelHeading: true,
    icon: Settings2,
    entryHref: APP_ROUTES.businessSettings,
    items: [
      { href: APP_ROUTES.businessSettings, label: "Profile & plan", group: "Your shop" },
      { href: APP_ROUTES.businessConfiguration, label: "How the shop runs", group: "Your shop" },
      { href: APP_ROUTES.businessFormats, label: "Business formats", group: "Your shop" },
      { href: APP_ROUTES.paymentsSettings, label: "How you get paid", group: "Connections" },
      { href: APP_ROUTES.integrationsEasyTax, label: "Tax (eTIMS)", group: "Connections" },
      {
        href: APP_ROUTES.businessIntegrationsPickupMtaani,
        label: "Pickup Mtaani",
        group: "Connections",
      },
      { href: APP_ROUTES.desktopSettings, label: "Desktop & LAN", group: "Connections" },
      { href: APP_ROUTES.businessImport, label: "Bring in data", group: "Connections" },
    ],
  },
  {
    // The person, not the shop. Cashiers and stock managers reach their profile from here.
    id: "you",
    title: "You",
    shortLabel: "You",
    blurb: "Your profile and help",
    icon: UserRound,
    entryHref: APP_ROUTES.myProfile,
    items: [
      { href: APP_ROUTES.myProfile, label: "My profile" },
      { href: APP_ROUTES.support, label: "Support" },
    ],
  },
];
