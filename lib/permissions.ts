export const Permission = {
  /** CSV / legacy JSON imports under Integrations (Phase 8). */
  IntegrationsImportsManage: "integrations.imports.manage",
  /** Optional opt-in EasyTax (KRA eTIMS) tax integration. */
  IntegrationsEasyTaxRead: "integrations.easytax.read",
  IntegrationsEasyTaxWrite: "integrations.easytax.write",
  BusinessManageSettings: "business.manage_settings",
  BusinessManageSubscription: "business.manage_subscription",
  /** View the unified activity / audit log portal. */
  AuditRead: "audit.read",
  UsersList: "users.list",
  UsersCreate: "users.create",
  UsersUpdate: "users.update",
  UsersDeactivate: "users.deactivate",
  UsersAssignRole: "users.assign_role",
  CatalogItemsRead: "catalog.items.read",
  CatalogItemsWrite: "catalog.items.write",
  /** Set or clear a product's barcode from the till, nothing else (ADR 0066). */
  CatalogItemsBarcode: "catalog.items.barcode",
  CatalogCategoriesWrite: "catalog.categories.write",
  CatalogItemsLinkSuppliers: "catalog.items.link_suppliers",
  CatalogGlobalRead: "catalog.global.read",
  CatalogGlobalAdopt: "catalog.global.adopt",
  PurchasingIntelligenceRead: "purchasing.intelligence.read",
  PurchasingPathBRead: "purchasing.path_b.read",
  PurchasingPathBWrite: "purchasing.path_b.write",
  PurchasingPathARead: "purchasing.path_a.read",
  PurchasingPathAWrite: "purchasing.path_a.write",
  PurchasingPaymentRead: "purchasing.payment.read",
  PurchasingPaymentWrite: "purchasing.payment.write",
  SuppliersRead: "suppliers.read",
  SuppliersWrite: "suppliers.write",
  MarketplaceSuppliersRead: "marketplace.suppliers.read",
  MarketplaceSuppliersConnect: "marketplace.suppliers.connect",
  InventoryRead: "inventory.read",
  InventoryWrite: "inventory.write",
  /** Mark products as medicines, set their dispensing class, edit the pharmacy profile. */
  PharmacyManage: "pharmacy.manage",
  /** Dispense prescription-only medicines and approve a cashier's sale of them. */
  PharmacyDispense: "pharmacy.dispense",
  /** Read dispensing records (prescriber and patient details). */
  PharmacyRecordsRead: "pharmacy.records.read",
  /** Add medical schemes and mark scheme claims submitted, paid or rejected. */
  PharmacyClaimsManage: "pharmacy.claims.manage",
  /** Clinic (ADR 0034): open a visit, find or add a patient. */
  ClinicReception: "clinic.reception",
  /** Clinic: work a visit, add the services given. */
  ClinicConsult: "clinic.consult",
  /** Clinic: write a prescription. */
  ClinicPrescribe: "clinic.prescribe",
  /** Clinic: carry out a test or procedure. */
  ClinicPerform: "clinic.perform",
  /** Clinic: stations, fee first, review visits. */
  ClinicManage: "clinic.manage",
  /** Transport: see the fleet and its documents. */
  TransportFleetRead: "transport.fleet.read",
  /** Transport: add and change vehicles, owners and documents. */
  TransportFleetManage: "transport.fleet.manage",
  /** Transport: routes, stages and the fare matrix. */
  TransportRoutesManage: "transport.routes.manage",
  /** Transport: create trips and assign vehicles and crew. */
  TransportTripsDispatch: "transport.trips.dispatch",
  /** Transport: declare what a trip or service day collected. */
  TransportCollectionsDeclare: "transport.collections.declare",
  /** Transport: verify a declared collection and close a handover. */
  TransportCollectionsVerify: "transport.collections.verify",
  /** Transport: record a remittance to a vehicle owner. */
  TransportRemit: "transport.remit",
  /** Transport: fleet, route, crew and owner reports. */
  TransportReportsRead: "transport.reports.read",
  /** Transport: service day, targets, verification and dispatch rules. */
  TransportSettingsManage: "transport.settings.manage",
  InventoryTransfer: "inventory.transfer",
  StocktakeRead: "stocktake.read",
  StocktakeRun: "stocktake.run",
  StocktakeApprove: "stocktake.approve",
  StocktakeDelete: "stocktake.delete",
  PricingRead: "pricing.read",
  PricingSellPriceSet: "pricing.sell_price.set",
  PricingCostPriceSet: "pricing.cost_price.set",
  PricingRulesManage: "pricing.rules.manage",
  PricingDiscountsManage: "pricing.discounts.manage",
  ShiftsOpen: "shifts.open",
  ShiftsClose: "shifts.close",
  ShiftsRead: "shifts.read",
  /** Owner/admin correction of opening float on an open shift. */
  ShiftsUpdate: "shifts.update",
  /** Approve or reject cash drawouts. */
  ShiftsDrawoutsApprove: "shifts.drawouts.approve",
  SalesSell: "sales.sell",
  /** Service businesses: manage services, categories and who performs each. */
  ServicesCatalogManage: "services.catalog.manage",
  RestaurantMenuManage: "restaurant.menu.manage",
  RestaurantKitchenUpdate: "restaurant.kitchen.update",
  RestaurantOrdersWrite: "restaurant.orders.write",
  RestaurantOrdersVoidSent: "restaurant.orders.void_sent",
  RestaurantBillsComp: "restaurant.bills.comp",
  CommissionsPlansManage: "commissions.plans.manage",
  CommissionsRead: "commissions.read",
  CommissionsReadOwn: "commissions.read_own",
  CommissionsAdjust: "commissions.adjust",
  CommissionsPayout: "commissions.payout",
  SalesVoidOwn: "sales.void.own",
  SalesVoidAny: "sales.void.any",
  SalesRefundCreate: "sales.refund.create",
  /** Correct mis-recorded tender (cash / M-Pesa / card / credit) on a completed sale. */
  SalesPaymentAdjust: "sales.payment.adjust",
  SalesIntelligenceRead: "sales.intelligence.read",
  StorefrontOrdersRead: "storefront.orders.read",
  NotificationsPromotionsManage: "notifications.promotions.manage",
  CreditsCustomersRead: "credits.customers.read",
  CreditsCustomersWrite: "credits.customers.write",
  CreditsSettingsWrite: "credits.settings.write",
  CreditsWalletWrite: "credits.wallet.write",
  CreditsClaimsIssue: "credits.claims.issue",
  CreditsClaimsReview: "credits.claims.review",
  PaymentsStkInitiate: "payments.stk.initiate",
  PaymentsGatewaysRead: "payments.gateways.read",
  PaymentsGatewaysWrite: "payments.gateways.write",
  PaymentsPlatformManage: "payments.platform.manage",
  SmsCreditsPurchase: "sms.credits.purchase",
  SmsCreditsLedgerRead: "sms.credits.ledger.read",
  AirtimeRead: "airtime.read",
  AirtimeSell: "airtime.sell",
  AirtimeManage: "airtime.manage",
  ReportsNotificationsRead: "reports.notifications.read",
  ReportsNotificationsWrite: "reports.notifications.write",
  ReportsExport: "reports.export",
  /** Talk to Us inbox */
  MessagesRead: "messages.read",
  MessagesReply: "messages.reply",
  /** WhatsApp CRM inbox. */
  CrmInboxRead: "crm.inbox.read",
  CrmInboxSend: "crm.inbox.send",
  CrmInboxManage: "crm.inbox.manage",
  /** No-code automation rules for the WhatsApp inbox. */
  CrmAutomationManage: "crm.automation.manage",
  /** Send WhatsApp broadcasts to customers. */
  CrmBroadcastSend: "crm.broadcast.send",
  /** Staff profiles + monthly payroll */
  StaffProfileRead: "staff.profile.read",
  StaffHrRead: "staff.hr.read",
  StaffHrUpdate: "staff.hr.update",
  PayrollView: "payroll.view",
  PayrollManage: "payroll.manage",
  PayrollRun: "payroll.run",
  PayrollSelfRead: "payroll.self.read",
  FinanceExpensesRead: "finance.expenses.read",
  FinanceExpensesWrite: "finance.expenses.write",
  FinanceExpensesManage: "finance.expenses.manage",
  FinanceReportsRead: "finance.reports.read",
  /** Grocery Checkout */
  GroceryInvoicesCreate: "grocery.invoices.create",
  GroceryInvoicesRead: "grocery.invoices.read",
  GroceryInvoicesCancel: "grocery.invoices.cancel",
  GroceryInvoicesPay: "grocery.invoices.pay",
  /** POS draft carts (cashier persistence) */
  PosDraftsRead: "pos.drafts.read",
  PosDraftsWrite: "pos.drafts.write",
  PosDraftsCancelOwn: "pos.drafts.cancel.own",
  PosDraftsCancelAny: "pos.drafts.cancel.any",
  /** Shared to-order pad */
  OrderPadWrite: "order_pad.write",
  OrderPadRead: "order_pad.read",
  OrderPadManage: "order_pad.manage",
} as const;

export function hasPermission(
  permissions: string[] | undefined,
  key: string,
): boolean {
  return permissions?.includes(key) ?? false;
}
