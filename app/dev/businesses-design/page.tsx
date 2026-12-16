"use client";

import { useEffect, useState } from "react";

import SuperAdminBusinessesPage from "@/app/super-admin/(console)/businesses/page";
import { STORAGE_KEYS } from "@/lib/config";

const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const daysAgo = (days: number) => ago(days * 24 * 60);

const rows = [
  {
    id: "b1",
    name: "Palmart",
    slug: "palmart",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: true,
    subscriptionTier: "growth",
    createdAt: daysAgo(84),
    updatedAt: ago(120),
    ownerName: "Amina Wanjiku",
    ownerEmail: "amina@palmart.co.ke",
    ownerPhone: "254712345678",
    tenantStatus: "ACTIVE",
    subscriptionBillingStatus: "ACTIVE",
  },
  {
    id: "b2",
    name: "Mama Mboga Fresh",
    slug: "mama-mboga-fresh",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: true,
    subscriptionTier: "starter",
    createdAt: daysAgo(21),
    updatedAt: ago(180),
    ownerName: "Grace Njeri",
    ownerEmail: "grace@mamamboga.co.ke",
    ownerPhone: "254720114500",
    tenantStatus: "ACTIVE",
    subscriptionBillingStatus: "ACTIVE",
  },
  {
    id: "b3",
    name: "Umoja Pharmacy",
    slug: "umoja-pharmacy",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: true,
    subscriptionTier: "growth",
    createdAt: daysAgo(12),
    updatedAt: ago(240),
    ownerName: "Dr. Peter Ochieng",
    ownerEmail: "peter@umojapharmacy.co.ke",
    ownerPhone: "254711223344",
    tenantStatus: "ACTIVE",
    subscriptionBillingStatus: "ACTIVE",
  },
  {
    id: "b4",
    name: "Green Basket Groceries",
    slug: "green-basket-groceries",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: true,
    subscriptionTier: "starter",
    createdAt: daysAgo(2),
    updatedAt: ago(40),
    ownerName: "Faith Mwikali",
    ownerEmail: "faith@greenbasket.co.ke",
    ownerPhone: "254733000411",
    tenantStatus: "ACTIVE",
    subscriptionBillingStatus: "ACTIVE",
  },
  {
    id: "b5",
    name: "Westlands Salon",
    slug: "westlands-salon",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: true,
    subscriptionTier: "starter",
    createdAt: daysAgo(33),
    updatedAt: ago(600),
    ownerName: "Brenda Achieng",
    ownerEmail: "brenda@westlandssalon.co.ke",
    ownerPhone: "254799882211",
    tenantStatus: "SUSPENDED",
    subscriptionBillingStatus: "SUSPENDED",
  },
  {
    id: "b6",
    name: "Nairobi Hardware",
    slug: "nairobi-hardware",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: false,
    subscriptionTier: "starter",
    createdAt: daysAgo(55),
    updatedAt: ago(1_200),
    ownerName: "Samuel Njoroge",
    ownerEmail: "samuel@nairobihardware.co.ke",
    ownerPhone: "254722440066",
    tenantStatus: "INACTIVE",
    subscriptionBillingStatus: "ACTIVE",
  },
  {
    id: "b7",
    name: "Old Town Mart",
    slug: "old-town-mart",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: false,
    subscriptionTier: "starter",
    createdAt: daysAgo(98),
    updatedAt: ago(1_500),
    ownerName: "Hassan Ali",
    ownerEmail: "hassan@oldtownmart.co.ke",
    ownerPhone: "254718770055",
    tenantStatus: "INACTIVE",
    subscriptionBillingStatus: "ACTIVE",
    blockedAt: daysAgo(1),
  },
  {
    id: "b8",
    name: "Rift Valley Suppliers",
    slug: "rift-valley-suppliers",
    currency: "KES",
    countryCode: "KE",
    timezone: "Africa/Nairobi",
    active: true,
    subscriptionTier: "enterprise",
    createdAt: daysAgo(4),
    updatedAt: ago(80),
    ownerName: "Dennis Kiprop",
    ownerEmail: "dennis@riftvalleysuppliers.co.ke",
    ownerPhone: "254705120900",
    tenantStatus: "ACTIVE",
    subscriptionBillingStatus: "ACTIVE",
  },
];

const devices = [
  { businessId: "b1", usersByKind: { phone: 3, computer: 1 }, lastSeenAt: ago(4) },
  { businessId: "b2", usersByKind: { phone: 1 }, lastSeenAt: ago(9) },
  { businessId: "b3", usersByKind: { tablet: 1 }, lastSeenAt: ago(110) },
  { businessId: "b4", usersByKind: { phone: 1 }, lastSeenAt: ago(40) },
  { businessId: "b5", usersByKind: { phone: 2 }, lastSeenAt: ago(340) },
  { businessId: "b6", usersByKind: { computer: 1 }, lastSeenAt: ago(1_200) },
  { businessId: "b7", usersByKind: { phone: 1 }, lastSeenAt: ago(1_500) },
  { businessId: "b8", usersByKind: { phone: 2, computer: 2, mobile_app: 1 }, lastSeenAt: ago(8) },
];

const printers = [
  {
    businessId: "b1",
    tills: 2,
    printing: 1,
    failing: 0,
    configured: 1,
    noPrinter: 0,
    lastPrintedAt: ago(5),
    desktopInstalls: 1,
    desktopWithPrinter: 1,
  },
  {
    businessId: "b2",
    tills: 1,
    printing: 0,
    failing: 1,
    configured: 0,
    noPrinter: 0,
    lastPrintedAt: ago(18),
    desktopInstalls: 0,
    desktopWithPrinter: 0,
  },
  {
    businessId: "b3",
    tills: 1,
    printing: 0,
    failing: 0,
    configured: 0,
    noPrinter: 1,
    lastPrintedAt: null,
    desktopInstalls: 0,
    desktopWithPrinter: 0,
  },
  {
    businessId: "b8",
    tills: 2,
    printing: 1,
    failing: 0,
    configured: 1,
    noPrinter: 0,
    lastPrintedAt: ago(14),
    desktopInstalls: 2,
    desktopWithPrinter: 1,
  },
];

const presence = {
  presence: {
    b1: { online: true, lastSeenAt: ago(1) },
    b2: { online: true, lastSeenAt: ago(1) },
    b8: { online: true, lastSeenAt: ago(1) },
  },
  guestPresence: {},
  tenantsOnline: 3,
  visitorsOnline: 0,
  tenantsOnSupport: 1,
  visitorsOnSupport: 0,
  tenantSessions: { b1: 2, b2: 1, b8: 2 },
  tenantLastSeen: { b1: ago(1), b2: ago(1), b3: ago(110), b4: ago(40), b8: ago(1) },
};

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function installMockApi() {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url.includes("/api/v1/super-admin/businesses/device-summary")) {
      return json(devices);
    }
    if (url.includes("/api/v1/super-admin/businesses/printer-summary")) {
      return json(printers);
    }
    if (url.includes("/api/v1/super-admin/support/presence")) {
      return json(presence);
    }
    if (url.includes("/api/v1/super-admin/email-recipients")) {
      return json({
        content: [{ businessId: "b3" }, { businessId: "b8" }],
        totalElements: 2,
        totalPages: 1,
        number: 0,
        size: 500,
        last: true,
        first: true,
      });
    }
    if (url.includes("/api/v1/super-admin/businesses")) {
      return json({
        content: rows,
        totalElements: rows.length,
        totalPages: 1,
        number: 0,
        size: 100,
        last: true,
        first: true,
      });
    }
    if (url.includes("/api/v1/")) {
      return json({});
    }
    return originalFetch(input, init);
  };
}

export default function BusinessesDesignPreview() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.superAdminAccessToken, "design-preview");
    installMockApi();
    setReady(true);
  }, []);

  if (!ready) return null;

  return (
    <div className="sa-console min-h-screen bg-[#e6e6e6] p-2 sm:p-3 lg:p-4">
      <div className="mx-auto min-h-[calc(100dvh-1rem)] max-w-[1440px] rounded-[22px] bg-white p-4 shadow-[0_1px_2px_rgba(20,20,20,0.04),0_18px_50px_-28px_rgba(20,20,20,0.35)] sm:p-6">
        <SuperAdminBusinessesPage />
      </div>
    </div>
  );
}
