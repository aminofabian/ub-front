export const APP_ROUTES = {
  overview: "/overview",
  /** Public help knowledge base (merchants + shoppers). */
  help: "/help",
  helpMerchants: "/help/merchants",
  helpShoppers: "/help/shoppers",
  /** Merchant guide: adding single products, groups, variants, and packages. */
  helpAddProducts: "/help/merchants/inventory/how-to-add-products",
  /** Merchant guide: suppliers, supplies, and purchase orders. */
  helpSupplierFlow:
    "/help/merchants/suppliers-supplies/complete-supplier-flow",
  /** Merchant guide: user roles and how to add users. */
  helpUserRoles: "/help/merchants/staff-branches/user-roles-add-users",
  /** Merchant master guide: get the most out of Kiosk (links to all guides). */
  helpKioskGuide: "/help/merchants/getting-started/get-the-most-from-kiosk",
  /** Merchant guide: opening the cashier / taking the first sale. */
  helpOpenCashier:
    "/help/merchants/getting-started/open-the-cashier-for-the-first-time",
  /** Merchant guide: USB / Bluetooth receipt printer on the till. */
  helpInstallPrinter: "/help/merchants/point-of-sale/install-a-receipt-printer",
  /** Merchant guide: turning on the online store / first web orders. */
  helpSetUpStorefront: "/help/merchants/storefront/set-up-your-online-store",
  /** Storefront customer password sign-in. */
  login: "/login",
  /** Shop staff / till / office sign-in (PIN + password). */
  staffLogin: "/login/staff",
  authHandoff: "/auth/handoff",
  /** Apex-only Google OAuth start (custom domains bounce here). */
  authGoogleOAuth: "/auth/oauth/google",
  signup: "/signup",
  signupStaff: "/signup/staff",
  verifyEmail: "/verify-email",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  superAdminLogin: "/super-admin/login",
  superAdminDashboard: "/super-admin",
  superAdminBusinesses: "/super-admin/businesses",
  superAdminAdoptions: "/super-admin/adoptions",
  superAdminCampaigns: "/super-admin/campaigns",
  superAdminCampaignNew: "/super-admin/campaigns/new",
  superAdminSettings: "/super-admin/settings",
  superAdminPlatformIntegrations: "/super-admin/platform/integrations",
  superAdminPlatformEasyTax: "/super-admin/platform/easytax",
  superAdminPlatformWhatsApp: "/super-admin/platform/whatsapp",
  superAdminPlatformSignup: "/super-admin/platform/signup",
  superAdminPlatformMediaStorage: "/super-admin/platform/media-storage",
  superAdminPlatformBranding: "/super-admin/platform/branding",
  superAdminPlatformBusinessTypes: "/super-admin/platform/business-types",
  superAdminPlatformSmsCredits: "/super-admin/platform/sms-credits",
  superAdminPlatformSubscription: "/super-admin/platform/subscription",
  superAdminPlatformSokoMind: "/super-admin/platform/sokomind",
  superAdminPlatformDomains: "/super-admin/platform/domains",
  superAdminPlatformDomainOffer: "/super-admin/platform/domain-offer",
  customDomainOffer: "/custom-domain",
  superAdminPlatformSupplierPortal: "/super-admin/platform/supplier-portal",
  superAdminPlatformMarketplaceSuppliers: "/super-admin/platform/marketplace-suppliers",
  superAdminPlatformPayments: "/super-admin/payments/platform",
  superAdminPlatformGlobalCatalog: "/super-admin/platform/global-catalog",
  superAdminPlatformLogs: "/super-admin/platform/logs",
  superAdminPlatformDesktopLicenses: "/super-admin/platform/desktop-licenses",
  superAdminPlatformLoadTest: "/super-admin/platform/load-test",
  business: "/business",
  businessLogs: "/business/logs",
  businessSettings: "/business/settings",
  businessConfiguration: "/business/configuration",
  businessBranding: "/business/branding",
  /** Add, remove or change the shop formats the business runs (restaurant + bar + lodging, …). */
  businessFormats: "/business/formats",
  businessThemes: "/business/themes",
  businessDesign: "/business/design",
  businessMobile: "/business/mobile",
  businessDomains: "/business/domains",
  businessIntegrationsPickupMtaani:
    "/business/integrations/pickup-mtaani",
  /** Optional opt-in EasyTax (KRA eTIMS) tax integration settings. */
  integrationsEasyTax: "/integrations/easytax",
  businessImport: "/business/import",
  billingRenew: "/business/billing/renew",
  branches: "/branches",
  users: "/users",
  /** Open staff profile drawer on Users (`?profile=<userId>`). */
  userProfile: (userId: string) =>
    `/users?profile=${encodeURIComponent(userId)}`,
  payroll: "/payroll",
  /** Recurring rent, utilities, and other fixed costs. */
  fixedCosts: "/fixed-costs",
  /** Expenses & net operating profit hub. */
  expenses: "/expenses",
  /** Daily profit pocketing calendar and month-to-month rate. */
  profitPocketing: "/business/pocketing",
  /** VAT report — collected, reversed, and payable for a chosen period. */
  taxVat: "/tax",
  /** Staff self-service payslip portal (login required). */
  myPay: "/my-pay",
  /** Staff self-service profile — pay, advances, workplace concern. */
  myProfile: "/my-profile",
  staffPayPortal: (phone: string) => `/pay/${encodeURIComponent(phone)}`,
  products: "/products",
  priceTags: "/products/price-tags",
  /** Make in-store barcodes for products that have none. */
  barcodes: "/products/barcodes",
  productsCatalog: "/products/catalog",
  /** Operator SKU ledger (sales, supplier spend). Static `p` so it does not collide with the storefront `/products/[handle]`. */
  productDossier: (slug: string) =>
    `/products/p/${encodeURIComponent(slug)}`,
  itemTypes: "/item-types",
  aisles: "/aisles",
  /** Service catalogue of a service business (kinyozi, salon, spa). */
  services: "/services",
  /** Ring a service at the counter against the person who did it. */
  servicesSell: "/services/sell",
  /** The queue and chairs of a service business. */
  servicesFloor: "/services/floor",
  /** First-time set-up for a service business: chairs, team, services, pay. */
  servicesSetup: "/services/setup",
  /** Bookings: who is coming, when, and with whom. */
  servicesAppointments: "/services/appointments",
  /** The day and week calendar of people and places. */
  servicesCalendar: "/services/calendar",
  /** Restaurant counter: ring dishes from the menu, take payment, call orders by number. */
  restaurantCounter: "/restaurant/counter",
  /** Tables, open orders and bills: orders paid after they are eaten. */
  restaurantFloor: "/restaurant/floor",
  /** What each kitchen station has to make now. */
  restaurantKitchen: "/restaurant/kitchen",
  /** Dishes, modifiers, headings and kitchen stations. */
  restaurantMenu: "/restaurant/menu",
  /** What sold from the menu and how long the kitchen took. */
  restaurantReports: "/restaurant/reports",
  /** What the stock can make, what to buy, what was lost. */
  restaurantPantry: "/restaurant/pantry",
  /** The front desk of a guest house: rooms, stays, who's in, arriving and leaving. */
  rooms: "/rooms",
  /** A staff member's own commission, tips, payouts and bookings. */
  myEarnings: "/my-earnings",
  /** What each staff member earned, was paid and is owed. */
  commissions: "/commissions",
  /** Simple store-room register — not sellable catalog / inventory stock. */
  store: "/store",
  /** Pharmacy: medicines, stock safety, dispensing log and pharmacy settings. */
  pharmacy: "/pharmacy",
  /** Clinic: today's visits, appointments, services and clinic settings (ADR 0034). */
  clinic: "/clinic",
  /** Transport: the fleet — vehicles, documents, status (transport scope, milestone M1). */
  transportFleet: "/transport/fleet",
  /** Routes, stages and the fare matrix. */
  transportRoutes: "/transport/routes",
  /** Today's trips, crew and dispatch. */
  transportTrips: "/transport/trips",
  /** Declared and verified daily collections, and handovers. */
  transportCollections: "/transport/collections",
  /** Fleet, route and crew reports. */
  transportReports: "/transport/reports",
  /** How transport runs: service day, targets, verification, dispatch blocking, category. */
  transportSettings: "/transport/settings",
  categories: "/categories",
  suppliers: "/suppliers",
  /** Cashier-style receive-stock till for one tenant supplier (name slug). */
  supplier: (slug: string) => `/supplier/${encodeURIComponent(slug)}`,
  supplierDirectory: "/supplier",
  marketplace: "/marketplace",
  /** Tenant-shelled marketplace — discover & inherit suppliers into the shop. */
  findSuppliers: "/find-suppliers",
  /** Purchase orders: list, status and outstanding quantities (`?po=` opens one). */
  order: "/order",
  /** Build a new purchase order on the supplier's product shelf. */
  orderNew: "/order/new",
  /** Orders placed and supplies received, filtered by Nairobi business day. */
  orderHistory: "/order/history",
  orderReceive: "/order/receive",
  marketplaceSupplier: (slug: string) =>
    `/marketplace/s/${encodeURIComponent(slug)}`,
  marketplaceProduct: (supplierSlug: string, productSlug: string) =>
    `/marketplace/s/${encodeURIComponent(supplierSlug)}/p/${encodeURIComponent(productSlug)}`,
  supplierPortalLogin: "/supplier-portal/login",
  supplierPortalClaim: "/supplier-portal/claim",
  supplierPortalOverview: "/supplier-portal/overview",
  supplierPortalProfile: "/supplier-portal/profile",
  supplierPortalCatalog: "/supplier-portal/catalog",
  supplierPortalOrders: "/supplier-portal/orders",
  supplierPortalShops: "/supplier-portal/shops",
  supplierPortalPayments: "/supplier-portal/payments",
  supplierPortalPaymentDetails: "/supplier-portal/payment-details",
  supplierPortalInvoices: "/supplier-portal/invoices",
  supplierPortalStatements: "/supplier-portal/statements",
  supplierPortalDeliveries: "/supplier-portal/deliveries",
  supplierPortalNotifications: "/supplier-portal/notifications",
  supplierPortalSettings: "/supplier-portal/settings",
  supplierPortalTeam: "/supplier-portal/team",
  supplierPortalMessages: "/supplier-portal/messages",
  supplierPortalReports: "/supplier-portal/reports",
  marketplaceProductEdits: "/marketplace/product-edits",
  customers: "/customers",
  customer: (id: string) => `/customers/${encodeURIComponent(id)}`,
  customerPhones: "/customers/phones",
  customerSegments: "/customers/segments",
  customerSms: "/customers/sms",
  customerEmailCampaigns: "/customers/email-campaigns",
  customerEmailCampaignNew: "/customers/email-campaigns/new",
  customerEmailCampaign: (id: string) =>
    `/customers/email-campaigns/${encodeURIComponent(id)}`,
  claimTab: "/claim-tab",
  messages: "/messages",
  inbox: "/inbox",
  /** WhatsApp inbox settings: AI auto-reply + knowledge base. */
  inboxSettings: "/inbox/settings",
  /** WhatsApp inbox automation rules (M3). */
  inboxAutomations: "/inbox/automations",
  /** WhatsApp inbox broadcasts (M4). */
  inboxBroadcasts: "/inbox/broadcasts",
  /** Live support chat with the Kiosk platform team. */
  support: "/support",
  superAdminMessages: "/super-admin/messages",
  /** Super-admin support inbox — every tenant's chat thread. */
  superAdminSupport: "/super-admin/support",
  superAdminServing: "/super-admin/serving",
  superAdminServingStaff: "/super-admin/serving/staff",
  superAdminServingTicket: (id: string) =>
    `/super-admin/serving/tickets/${encodeURIComponent(id)}`,
  /** Credit sales put on tab — period pulse + feed. */
  creditsOnTab: "/credits",
  creditsPaymentClaims: "/credits/payment-claims",
  /** Owner: compare and settle customer balances between the shop PC and online (ADR 0078). */
  creditsBalanceSync: "/credits/balance-sync",
  purchasingIntelligence: "/purchasing/intelligence",
  purchasingAddSupplies: "/supplies",
  /** Supply spend report: period totals, trend, and supplier/category mix. */
  purchasingSpend: "/supplies/spend",
  purchasingApAging: "/purchasing/ap-aging",
  /** Orders a connected supplier sent this shop to confirm (ADR 0041). */
  purchasingTradeOrders: "/purchasing/trade-orders",
  purchasingRecordPayment: "/purchasing/record-payment",
  inventoryStock: "/inventory/stock",
  inventoryRestock: "/inventory/restock",
  /** The old out-of-stock entry sheet: correct a count directly, not a purchase list. */
  inventoryRestockCorrections: "/inventory/restock/stock-corrections",
  inventoryValuation: "/inventory/valuation",
  /** Supplier-shaped daily restock run: who to order from and draft their POs. */
  inventoryOrderRun: "/inventory/order-run",
  inventoryTransfers: "/inventory/transfers",
  inventoryStockTake: "/inventory/stock-take",
  inventoryStockTakeMyStats: "/inventory/stock-take/my-stats",
  inventoryStockTakeBatches: "/inventory/stock-take/batches",
  inventoryStockTakeDailyAudit: "/inventory/stock-take/daily-audit",
  inventoryStockTakeDailyAuditReview: "/inventory/stock-take/daily-audit/review",
  inventoryStockTakeInvestigations: "/inventory/stock-take/investigations",
  inventoryStockTakeReconciliation: "/inventory/stock-take/reconciliation",
  inventoryStockTakeBarUsage: "/inventory/stock-take/bar-usage",
  inventoryStockTakeRestock: "/inventory/stock-take/restock",
  inventoryStockTakeRestockOrders: "/inventory/stock-take/restock/orders",
  inventoryOrderPad: "/inventory/order-pad",
  inventorySupplyBatches: "/inventory/supply-batches",
  /** Supplier × last-ten-batches heatmap. */
  inventorySupplyBatchPulse: "/inventory/supply-batches/pulse",
  inventoryCostIssues: "/inventory/cost-issues",
  inventoryMissingBarcodes: "/inventory/missing-barcodes",
  inventoryMissingImages: "/inventory/missing-images",
  pricing: "/pricing",
  discounts: "/discounts",
  shifts: "/shifts",
  drawerOpens: "/shifts/drawer",
  analytics: "/analytics",
  analyticsActivity: "/analytics/activity",
  analyticsCustomers: "/analytics/customers",
  sales: "/sales",
  salesBestSellers: "/sales/best-sellers",
  salesByHour: "/sales/by-hour",
  salesTransactions: "/sales/transactions",
  salesPendingCarts: "/sales/pending-carts",
  salesReports: "/sales/reports",
  storefrontWebOrders: "/storefront/web-orders",
  /** A supplier's trade desk: orders buyers sent from the shop (ADR 0040). */
  // A supplier's own pages. Short addresses: the shop's address already says whose they are.
  storefrontTradeOrders: "/trade",
  storefrontSupplierPage: "/trade/your-page",
  promoCampaigns: "/business/promotions",
  salesQuick: "/sales/quick",
  cashier: "/cashier",
  butcher: "/butcher",
  butcherProducts: "/butcher/products",
  butcherAnalytics: "/butcher/analytics",
  butcherSuppliers: "/butcher/suppliers",
  /** Department / floor counter (formerly /grocery). */
  clerk: "/clerk",
  clerkInvoices: "/clerk/invoices",
  /** @deprecated Prefer `clerk` — kept as alias for older bookmarks/code. */
  grocery: "/clerk",
  /** @deprecated Prefer `clerkInvoices`. */
  groceryInvoices: "/clerk/invoices",
  shop: "/shop",
  shopAccount: "/shop/account",
  shopCart: "/shop/cart",
  shopBook: "/shop/book",
  /** Tenant-host shortcut that lands on that shop's install page. */
  shopApp: "/app",
  /** Per-shop ecommerce PWA — install, manifest, and generated icons. */
  shopperPwa: (slug: string) => `/pwa/${encodeURIComponent(slug)}`,
  shopCheckout: "/shop/checkout",
  /** Guest order tracking by short code (scope §15). */
  shopOrderTrack: (code: string) => `/shop/o/${encodeURIComponent(code)}`,
  /** The buyer's page for a trade order they placed with a supplier. */
  shopTradeOrder: (orderId: string) => `/shop/trade-order/${encodeURIComponent(orderId)}`,
  barcode: "/barcode",
  paymentsSettings: "/payments/settings",
  /** Day tender tape — chronological sale payments for reconciling / following along. */
  paymentsDayLedger: "/payments/day",
  /** Kiosk Pay wallet ledger + withdrawal history. */
  paymentsKioskPay: "/payments/kiosk-pay",
  /** Airtime resale history + float status. */
  airtime: "/payments/airtime",
  /** Storefront airtime purchases and commission earned. */
  onlineAirtime: "/payments/online-airtime",
  /** Public storefront airtime purchase. */
  shopAirtime: "/shop/airtime",
  /** Desktop SKU: license, LAN sharing, local backups (DESKTOP_INSTALLATION.md). */
  desktopSettings: "/settings/desktop",
  tenantSuspended: "/_status/suspended",
  tenantInactive: "/_status/inactive",
} as const;

import { shopItemPathFromCard } from "./shop-item-url";

/** Public product detail — Shopify-style `/products/{handle}?variant=`. */
export function shopItemPath(sku: string): string {
  return shopItemPathFromCard({ sku });
}

export { shopItemPathFromCard };

/** Dashboard category detail by slug. */
export function categorySlugPath(slug: string): string {
  return `/categories/${encodeURIComponent(slug)}`;
}

/** Dashboard category analytics by slug. */
export function categoryAnalyticsPath(slug: string): string {
  return `/categories/${encodeURIComponent(slug)}/analytics`;
}

export const API_ROUTES = {
  login: "/api/v1/auth/login",
  loginPin: "/api/v1/auth/login-pin",
  unlockPin: "/api/v1/auth/unlock-pin",
  loginBranches: "/api/v1/auth/branches",
  register: "/api/v1/auth/register",
  emailLookup: "/api/v1/auth/email-lookup",
  verifyEmail: "/api/v1/auth/verify-email",
  resendVerification: "/api/v1/auth/resend-verification",
  passwordForgot: "/api/v1/auth/password/forgot",
  passwordReset: "/api/v1/auth/password/reset",
  logout: "/api/v1/auth/logout",
  refresh: "/api/v1/auth/refresh",
  clearSessionCookie: "/api/v1/auth/clear-session-cookie",
  me: "/api/v1/me",
  shopperHub: "/api/v1/me/shopper",
  shopperNotifications: "/api/v1/me/shopper/notifications",
  notifications: "/api/v1/notifications",
  notificationPreferences: "/api/v1/me/notification-preferences",
  shopperNotificationSubscriptions:
    "/api/v1/me/shopper/notification-subscriptions",
  businessMe: "/api/v1/businesses/me",
  branches: "/api/v1/branches",
  users: "/api/v1/users",
  staff: "/api/v1/staff",
  payroll: "/api/v1/payroll",
  roles: "/api/v1/roles",
  items: "/api/v1/items",
  salesOrders: "/api/v1/sales-orders",
  tradeAccounts: "/api/v1/trade-accounts",
  salesInvoices: "/api/v1/sales-invoices",
  tradeOrdersIncoming: "/api/v1/trade-orders/incoming",
  tradeOrdersOutgoing: "/api/v1/trade-orders/outgoing",
  itemTypes: "/api/v1/item-types",
  aisles: "/api/v1/aisles",
  services: "/api/v1/services",
  serviceCategories: "/api/v1/service-categories",
  serviceStations: "/api/v1/service-stations",
  serviceTickets: "/api/v1/service-tickets",
  serviceTeam: "/api/v1/service-team",
  serviceResources: "/api/v1/service-resources",
  serviceHelperRoles: "/api/v1/service-helper-roles",
  servicePackages: "/api/v1/service-packages",
  serviceBookingHours: "/api/v1/service-booking-hours",
  commissions: "/api/v1/commissions",
  restaurant: "/api/v1/restaurant",
  rooms: "/api/v1/rooms",
  storeItems: "/api/v1/store-items",
  /** Store room ↔ inventory connection choice + census. */
  storeRoomSettings: "/api/v1/store-items/settings",
  /** Store-room take-outs / put-ins and the activity trail. */
  storeRoomMovements: "/api/v1/store-room/movements",
  storeRoomInheritOrder: "/api/v1/store-room/inherit-order",
  categories: "/api/v1/categories",
  globalCatalog: "/api/v1/global-catalog",
  publicMarketplace: "/api/v1/public/marketplace",
  marketplace: "/api/v1/marketplace",
  supplierPortalAuthLogin: "/api/v1/supplier-portal/auth/login",
  supplierPortalAuthClaimConfig: "/api/v1/supplier-portal/auth/claim/config",
  supplierPortalAuthClaimSendCode: "/api/v1/supplier-portal/auth/claim/send-code",
  supplierPortalAuthClaimVerifyCode: "/api/v1/supplier-portal/auth/claim/verify-code",
  supplierPortalAuthClaimVerifyInvite: "/api/v1/supplier-portal/auth/claim/verify-invite",
  supplierPortalAuthClaimComplete: "/api/v1/supplier-portal/auth/claim/complete",
  supplierPortalProfile: "/api/v1/supplier-portal/profile",
  supplierPortalEasyTax: "/api/v1/supplier-portal/easytax",
  supplierPortalHub: "/api/v1/supplier-portal/hub",
  supplierPortalHubShops: "/api/v1/supplier-portal/hub/shops",
  supplierPortalProducts: "/api/v1/supplier-portal/products",
  supplierPortalOrders: "/api/v1/supplier-portal/orders",
  supplierPortalPayments: "/api/v1/supplier-portal/payments",
  supplierPortalPaymentDetails: "/api/v1/supplier-portal/payment-details",
  supplierPortalInvoices: "/api/v1/supplier-portal/invoices",
  supplierPortalStatements: "/api/v1/supplier-portal/statements",
  supplierPortalDeliveries: "/api/v1/supplier-portal/deliveries",
  supplierPortalNotifications: "/api/v1/supplier-portal/notifications",
  supplierPortalSessions: "/api/v1/supplier-portal/sessions",
  supplierPortalTeam: "/api/v1/supplier-portal/team",
  supplierPortalMessages: "/api/v1/supplier-portal/messages",
  supplierPortalReports: "/api/v1/supplier-portal/reports",
  support: "/api/v1/support",
  superAdminSupport: "/api/v1/super-admin/support",
  superAdminStanding: "/api/v1/super-admin/standing",
  superAdminServing: "/api/v1/super-admin/serving",
  marketplaceProductEditRequests: "/api/v1/marketplace/product-edit-requests",
  supplierPortalCapabilities: "/api/v1/supplier-portal/capabilities",
  superAdminAuthLogin: "/api/v1/super-admin/auth/login",
  superAdminAuthRefresh: "/api/v1/super-admin/auth/refresh",
  superAdminMe: "/api/v1/super-admin/me",
  superAdminBusinesses: "/api/v1/super-admin/businesses",
  superAdminEmailRecipients: "/api/v1/super-admin/email-recipients",
  superAdminEmailCampaigns: "/api/v1/super-admin/email-campaigns",
  superAdminPlatformPaymentGateways:
    "/api/v1/super-admin/payments/platform-gateways",
  superAdminKioskPay: "/api/v1/super-admin/payments/kiosk-pay",
  superAdminDaraja: "/api/v1/super-admin/payments/daraja",
  superAdminMpesaCustody: "/api/v1/super-admin/payments/mpesa-custody",
  superAdminMpesaCustodySettlements:
    "/api/v1/super-admin/payments/mpesa-custody/settlements",
  superAdminMpesaCustodySettlementRetry: (id: string) =>
    `/api/v1/super-admin/payments/mpesa-custody/settlements/${encodeURIComponent(id)}/retry`,
  superAdminTenantPaymentMethods:
    "/api/v1/super-admin/payments/tenant-methods",
  superAdminStkPushes: "/api/v1/super-admin/payments/stk-pushes",
  superAdminPlatformPaid: "/api/v1/super-admin/payments/stk-pushes/platform-paid",
  superAdminAirtime: "/api/v1/super-admin/airtime",
  superAdminPlatformIntegrations: "/api/v1/super-admin/platform/integrations",
  superAdminPlatformEasyTax: "/api/v1/super-admin/integrations/easytax",
  superAdminPlatformMediaStorage: "/api/v1/super-admin/platform/media-storage",
  superAdminPlatformAuth: "/api/v1/super-admin/platform/auth",
  superAdminPlatformBranding: "/api/v1/super-admin/platform/branding",
  superAdminPlatformBusinessTypes: "/api/v1/super-admin/platform/business-types",
  /** Public, merged, enabled-only business-type catalogue (ADR 0029) — onboarding, hub, storefront. */
  publicBusinessTypes: "/api/v1/public/business-types",
  superAdminPlatformSokoMind: "/api/v1/super-admin/platform/sokomind",
  superAdminPlatformDomains: "/api/v1/super-admin/platform/domains",
  superAdminPlatformDomainsCoolifyDiagnose:
    "/api/v1/super-admin/platform/domains/coolify/diagnose",
  superAdminPlatformDomainOrders: "/api/v1/super-admin/platform/domain-orders",
  superAdminDomainOffer: "/api/v1/super-admin/platform/domain-offer",
  publicDomainOffer: "/api/v1/public/domain-offer",
  superAdminPlatformOverview: "/api/v1/super-admin/platform/overview",
  superAdminSmsCreditsSettings: "/api/v1/super-admin/platform/sms-credits/settings",
  superAdminSmsCreditsTiers: "/api/v1/super-admin/platform/sms-credits/tiers",
  superAdminSmsCreditsUsage: "/api/v1/super-admin/platform/sms-credits/usage",
  superAdminSmsCreditsBusiness: (businessId: string) =>
    `/api/v1/super-admin/businesses/${businessId}/sms-credits`,
  superAdminSubscriptionSettings: "/api/v1/super-admin/platform/subscription/settings",
  superAdminSubscriptionPlans: "/api/v1/super-admin/platform/subscription/plans",
  superAdminSubscriptionDunning: "/api/v1/super-admin/platform/subscription/dunning",
  superAdminBusinessSubscription: (businessId: string) =>
    `/api/v1/super-admin/businesses/${businessId}/subscription`,
  superAdminPlatformSupplierPortal: "/api/v1/super-admin/platform/supplier-portal",
  superAdminMarketplaceSuppliers: "/api/v1/super-admin/marketplace/suppliers",
  superAdminGlobalCatalog: "/api/v1/super-admin/global-catalog",
  superAdminPlatformDesktopLogs: "/api/v1/super-admin/platform/desktop-logs",
  superAdminPlatformRequestLogs: "/api/v1/super-admin/platform/request-logs",
  superAdminCrmWebhookEvents: "/api/v1/super-admin/platform/crm-webhook-events",
  superAdminPlatformDesktopLicenses: "/api/v1/super-admin/desktop-licenses",
  superAdminPlatformDesktopInstalls: "/api/v1/super-admin/desktop-installs",
  superAdminLoadTest: "/api/v1/super-admin/load-test",
  platformDesktopLogIngest: "/api/v1/platform/desktop-logs",
  aiStatus: "/api/v1/ai/status",
  aiChat: "/api/v1/ai/chat",
  aiFeedback: "/api/v1/ai/feedback",
  aiRouteGuide: "/api/v1/ai/route-guide",
  aiPriceRadar: "/api/v1/ai/price-radar",
  aiProductPolish: "/api/v1/ai/product-polish",
  aiBrandingLogoGenerate: "/api/v1/ai/branding/logo/generate",
  aiBrandingLogoQuota: "/api/v1/ai/branding/logo/quota",
  aiBrandingAppIconGenerate: "/api/v1/ai/branding/app-icon/generate",
  supplierPortalAiStatus: "/api/v1/supplier-portal/ai/status",
  supplierPortalAiChat: "/api/v1/supplier-portal/ai/chat",
  supplierPortalAiFeedback: "/api/v1/supplier-portal/ai/feedback",
  supplierPortalAiRouteGuide: "/api/v1/supplier-portal/ai/route-guide",
  paymentGatewaysAvailable: "/api/v1/payments/gateways/available",
  paymentGatewaysMpesaCustody: "/api/v1/payments/gateways/mpesa-custody",
  paymentGateways: "/api/v1/payments/gateways",
  paymentKioskPay: "/api/v1/payments/kiosk-pay",
  smsCreditsBalance: "/api/v1/sms-credits/balance",
  smsCreditsLedger: "/api/v1/sms-credits/ledger",
  smsCreditsPurchase: "/api/v1/sms-credits/purchase",
  smsCreditsPurchaseStatus: (id: string) => `/api/v1/sms-credits/purchases/${id}`,
  subscriptionBillingStatus: "/api/v1/subscription/billing-status",
  subscriptionPlans: "/api/v1/subscription/plans",
  subscriptionRenewalQuote: "/api/v1/subscription/renewal-quote",
  subscriptionRenew: "/api/v1/subscription/renew",
  subscriptionRenewalOrder: (id: string) =>
    `/api/v1/subscription/renewal-orders/${encodeURIComponent(id.trim())}`,
  airtime: "/api/v1/airtime",
  paymentSupplierPayout: "/api/v1/payments/supplier-payout",
  paymentDisplayInstructions: "/api/v1/payments/display-instructions",
  auditEvents: "/api/v1/audit-events",
} as const;

/** Spring Data page query (flat params). */
export const DEFAULT_PAGE_QUERY = "page=0&size=100";

export const STORAGE_KEYS = {
  accessToken: "ub.accessToken",
  refreshToken: "ub.refreshToken",
  tenantHost: "ub.tenantHost",
  tenantId: "ub.tenantId",
  superAdminAccessToken: "ub.sa.accessToken",
  /** Non-secret session hints (exp / businessId / sub) — survive HMR, not the JWT. */
  sessionClaims: "ub.sessionClaims",
  supplierPortalAccessToken: "ub.sp.accessToken",
  supplierPortalSessionId: "ub.sp.sessionId",
  /** Set on tenant origin after SA impersonation handoff; drives the support banner. */
  impersonationSession: "ub.impersonation",
  /** Billing-suspended login gate — cleared after successful renewal. */
  billingGate: "ub.billingGate",
  /**
   * Set for this tab when the user explicitly signs out. Blocks cookie restore
   * until the next intentional sign-in. Session-scoped so a new tab can still
   * resume a session the user did not sign out of.
   */
  explicitSignOut: "ub.explicitSignOut",
  /** Per-shop PWA invite: hide the floating install chip after install or dismiss. */
  shopperPwaInvite: (slug: string) => `ub.shopperPwa.${slug}`,
  /** Client-side ops errors (API unreachable / proxy config) — admin logs page. */
  opsClientLog: "ub.opsClientLog",
} as const;

export {
  SESSION_PRESENCE_COOKIE,
  SESSION_PRESENCE_MAX_AGE_SEC,
} from "@/lib/auth-route-guard";

export const ERROR_CODES = {
  tokenExpired: "token_expired",
  refreshAlreadyRotated: "refresh_already_rotated",
  sessionIdleExpired: "session_idle_expired",
} as const;

/** RFC 7807 `title` from the API (e.g. JWT filter) — keep in sync with backend. */
export const PROBLEM_TITLES = {
  invalidOrExpiredAccessToken: "Invalid or expired access token",
  refreshAlreadyRotated: "Refresh token already rotated",
  sessionIdleExpired: "Session idle timeout expired",
} as const;

const RAW_API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ?? "";
const RAW_REALTIME_WS_ORIGIN =
  process.env.NEXT_PUBLIC_REALTIME_WS_ORIGIN?.trim() ?? "";

/** Platform apex domain — tenant shops are `{slug}.kiosk.ke`. */
export const PLATFORM_DOMAIN = "kiosk.ke";

/** Hosted Java API origin (no trailing slash). */
export const REMOTE_API_ORIGIN = "https://kiosk.zelisline.com";

function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, "");
}

function isPlatformProductionHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "kiosk.ke" ||
    host.endsWith(".kiosk.ke") ||
    host === "palmart.co.ke" ||
    host.endsWith(".palmart.co.ke")
  );
}

/**
 * Java API origin for server-side fetches (SSR, Route Handlers, server components).
 */
export function getServerApiOrigin(): string {
  const raw =
    process.env.BACKEND_ORIGIN?.trim() ||
    process.env.API_BACKEND_ORIGIN?.trim() ||
    "";
  return normalizeOrigin(raw) || REMOTE_API_ORIGIN;
}

/**
 * Browser-visible API origin for REST calls.
 *
 * Strategy: in the browser, ALWAYS return "" so that {@link apiUrl} produces a
 * same-origin path like `/api/v1/...`. The Next.js BFF (see `next.config.ts`
 * `rewrites`) transparently forwards those to the Java backend.
 *
 * Same-origin browser traffic eliminates CORS preflights entirely — backend
 * 502/503s no longer surface as misleading "No 'Access-Control-Allow-Origin'
 * header" errors, and CORS allow-list drift in env vars cannot break the
 * storefront.
 *
 * {@code NEXT_PUBLIC_API_BASE_URL} is intentionally ignored at runtime in the
 * browser — it's only honored on the server (SSR/route handlers) where there
 * is no CORS and the BFF rewrite path is not exercised. This prevents a stale
 * Vercel env var (e.g. {@code https://kiosk.zelisline.com}) from re-introducing
 * cross-origin requests that we've worked hard to eliminate.
 */
export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return "";
  }
  const normalizedEnv = normalizeOrigin(RAW_API_BASE_URL);
  if (normalizedEnv.length > 0) {
    return normalizedEnv;
  }
  return "";
}

/** Absolute or same-origin URL for `/api/v1/...` paths. */
export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const browserOrigin = getApiBaseUrl();
  if (browserOrigin) {
    return `${normalizeOrigin(browserOrigin)}${normalizedPath}`;
  }
  if (typeof window === "undefined") {
    return `${getServerApiOrigin()}${normalizedPath}`;
  }
  return normalizedPath;
}

let realtimeWsOriginWarningLogged = false;

function warnOnce(message: string) {
  if (realtimeWsOriginWarningLogged) return;
  realtimeWsOriginWarningLogged = true;
  console.warn(message);
}

/**
 * Java API origin used for browser WebSocket connections.
 *
 * <p>WebSockets cannot be proxied through the Next.js BFF/rewrites, so the
 * browser must open the socket directly on the Java API origin. In production,
 * set {@code NEXT_PUBLIC_REALTIME_WS_ORIGIN} to the Java API origin (e.g.
 * {@code https://api.zelisline.com}), NOT the Next.js frontend origin.
 *
 * <p>If the resolved origin happens to share the page host, we still return it
 * (desktop SKU and some custom proxies serve both from the same origin), but we
 * log an actionable warning once so deployments with a Vercel/Next.js frontend
 * in front of a separate backend can diagnose why the upgrade fails.
 */
function resolveJavaApiOriginForWebSocket(): string {
  const pageHost =
    typeof window !== "undefined" ? window.location.host : "";

  if (RAW_REALTIME_WS_ORIGIN.length > 0) {
    return RAW_REALTIME_WS_ORIGIN;
  }

  const apiBase = normalizeOrigin(RAW_API_BASE_URL);
  if (apiBase.length > 0) {
    try {
      const apiHost = new URL(apiBase).host;
      if (pageHost && apiHost === pageHost) {
        warnOnce(
          "[realtime] NEXT_PUBLIC_API_BASE_URL resolves to the same host as the page. " +
            "WebSockets cannot be proxied through Next.js rewrites. " +
            "Set NEXT_PUBLIC_REALTIME_WS_ORIGIN to the Java API origin to avoid connection failures.",
        );
      }
    } catch {
      /* malformed URL — fall through */
    }
    return apiBase;
  }

  if (pageHost && new URL(REMOTE_API_ORIGIN).host === pageHost) {
    warnOnce(
      "[realtime] The default WebSocket origin matches the page host. " +
        "If the Next.js frontend is served from this host, WebSocket upgrades will fail " +
        "because Next.js cannot proxy WebSockets. Set NEXT_PUBLIC_REALTIME_WS_ORIGIN " +
        "to the Java API origin at build time.",
    );
  }
  return REMOTE_API_ORIGIN;
}

export function resolveRealtimeWebSocketBaseUrl(): string {
  if (typeof window === "undefined") {
    return "";
  }

  const pageIsHttps = window.location.protocol === "https:";

  const api = new URL(resolveJavaApiOriginForWebSocket());
  api.protocol = pageIsHttps || api.protocol === "https:" ? "wss:" : "ws:";
  return `${api.origin}/api/v1/realtime`;
}


/** This app in the browser (no trailing slash). Align with APP_PUBLIC_FRONTEND_BASE_URL on the API. */
export const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_BASE_URL ?? "http://localhost:3000";

/**
 * Platform marketing/onboarding apex. Assigned shops are `{slug}.kiosk.ke`.
 * Tenant custom domains (e.g. palmart.co.ke) must never be treated as this.
 */
export function platformApexHostname(): string {
  return PLATFORM_DOMAIN;
}

/** True when {@code host} is the platform apex or {@code www.} apex (not a tenant subdomain). */
export function isPlatformApexHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (h.startsWith("www.")) {
    return h.slice(4) === PLATFORM_DOMAIN;
  }
  return h === PLATFORM_DOMAIN;
}

/** Business UUID for local dev when Host is not a mapped tenant domain. */
export const PUBLIC_TENANT_ID = process.env.NEXT_PUBLIC_TENANT_ID?.trim() ?? "";

const BARE_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isLocalHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return BARE_LOCAL_HOSTS.has(h) || h.endsWith(".localhost");
}

/**
 * Parent origin for `{slug}.{parent}` shop URLs.
 *
 * Production always uses {@link PLATFORM_DOMAIN} ({@code kiosk.ke}).
 * {@link APP_BASE_URL} may be a tenant custom domain (palmart.co.ke) and must
 * not become the slug suffix. Localhost keeps `{slug}.localhost:{port}`.
 */
function resolveAppBaseUrl(): string {
  if (typeof window !== "undefined" && isLocalHostname(window.location.hostname)) {
    const port = window.location.port ? `:${window.location.port}` : "";
    return `${window.location.protocol}//localhost${port}`;
  }
  try {
    const env = new URL(APP_BASE_URL);
    if (isLocalHostname(env.hostname) && typeof window === "undefined") {
      return APP_BASE_URL;
    }
  } catch {
    /* APP_BASE_URL missing a protocol */
  }
  return `https://${PLATFORM_DOMAIN}`;
}

/** Browser origin for `{slug}.kiosk.ke` (or `{slug}.localhost` in local dev). */
export function slugDerivedShopUrl(slug: string): string {
  const s = slug.trim().toLowerCase();
  if (!s) {
    return "";
  }
  try {
    const base = new URL(resolveAppBaseUrl());
    const host = `${s}.${base.hostname}`;
    const port = base.port ? `:${base.port}` : "";
    return `${base.protocol}//${host}${port}`;
  } catch {
    if (typeof window !== "undefined" && isLocalHostname(window.location.hostname)) {
      try {
        const origin = new URL(window.location.origin);
        return `${origin.protocol}//${s}.localhost${origin.port ? `:${origin.port}` : ""}`;
      } catch {
        /* give up */
      }
    }
    return s ? `https://${s}.${PLATFORM_DOMAIN}` : "";
  }
}

/**
 * Browser origin for an explicit tenant hostname (e.g. the active primary
 * domain). Reuses the protocol+port from the resolved base URL so localhost dev
 * keeps `http://...:3000` while production hosts get the canonical https URL.
 *
 * Returns `""` when the host is blank, already an absolute URL we cannot parse,
 * or contains anything other than a hostname/port pair — callers should fall
 * back to {@link slugDerivedShopUrl} in that case.
 */
export function hostDerivedShopUrl(
  hostname: string | null | undefined,
): string {
  const raw = (hostname ?? "").trim().toLowerCase();
  if (!raw) {
    return "";
  }
  if (raw.includes("/") || raw.includes(" ")) {
    return "";
  }
  try {
    const base = new URL(resolveAppBaseUrl());
    const port = base.port ? `:${base.port}` : "";
    return `${base.protocol}//${raw}${port}`;
  } catch {
    if (typeof window !== "undefined") {
      try {
        const origin = new URL(window.location.origin);
        return `${origin.protocol}//${raw}${origin.port ? `:${origin.port}` : ""}`;
      } catch {
        /* give up */
      }
    }
    return "";
  }
}
