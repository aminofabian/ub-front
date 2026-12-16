"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  MessageCircle,
  MessagesSquare,
  RefreshCw,
  Trash2,
} from "lucide-react";

import { DashboardFeedback } from "@/components/dashboard-page-ui";
import {
  showThemedConfirmToast,
  showThemedErrorToast,
  showThemedSuccessToast,
} from "@/components/super-admin/themed-confirm-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_ROUTES, slugDerivedShopUrl } from "@/lib/config";
import {
  type CreateSaBusinessPayload,
  type SaBusinessRow,
  type SaPrinterSummary,
  type SaSupportPresencePayload,
  type SaTenantDeviceSummary,
  blockSaBusiness,
  createSaBusiness,
  deleteSaBusiness,
  ensureSaTenantSupportThread,
  fetchAllSaBusinesses,
  fetchSaPrinterSummary,
  fetchSaTenantDeviceSummary,
  fetchSaEmailRecipients,
  fetchSaSupportPresence,
  reactivateSaBusinessSubscription,
} from "@/lib/super-admin-api";

import {
  BusinessesTheatre,
  DEVICE_SUMMARY_DAYS,
  type BusinessesPanel,
  type TenantArrival,
} from "./_components/businesses-theatre";
import { PRINTER_SUMMARY_DAYS } from "./_components/printer-status";
import {
  DEFAULT_FILTERS,
  EMPTY_PRESENCE,
  type TenantFilters,
  buildPresenceIndex,
  filterTenants,
  filtersFromSearch,
  filtersToSearch,
  formatAgo,
  isSuspendedTenant,
  paginateTenants,
  presenceOf,
  segmentCounts,
  sortTenants,
  tenantPageFromSearch,
  whatsappHref,
} from "./_components/tenant-filters";

/** How long a tenant is flagged "just came online" after it arrives. */
const ARRIVAL_HIGHLIGHT_MS = 45_000;
const ARRIVAL_LISTED_MS = 120_000;

const PRIMARY_BTN =
  "h-9 rounded-[10px] bg-[#1a3328] px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-[#142a20]";

const FIELD_LABEL = "text-[12px] font-medium text-[#5c5c5c]";
const FIELD_INPUT = "h-9 rounded-[10px] border-border/80 bg-[#fafafa] text-[13px]";

function slugifyName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function formatTenantDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-KE");
}

function tenantManageHref(b: SaBusinessRow) {
  const q = new URLSearchParams({
    name: b.name,
    slug: b.slug,
    tier: b.subscriptionTier,
    active: b.active ? "1" : "0",
  });
  return `${APP_ROUTES.superAdminBusinesses}/${encodeURIComponent(b.id)}?${q.toString()}`;
}

function panelFromHash(hash: string): BusinessesPanel | null {
  const id = hash.replace(/^#/, "");
  if (!id) return null;
  if (id === "create") return { kind: "create" };
  if (id.startsWith("business-")) {
    const businessId = id.slice("business-".length);
    if (businessId) return { kind: "business", id: businessId };
  }
  return null;
}

export default function SuperAdminBusinessesPage() {
  const [rows, setRows] = useState<SaBusinessRow[]>([]);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [primaryDomain, setPrimaryDomain] = useState("");
  const [currency, setCurrency] = useState("KES");
  const [countryCode, setCountryCode] = useState("KE");
  const [timezone, setTimezone] = useState("Africa/Nairobi");
  const [tier, setTier] = useState("starter");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [blockingId, setBlockingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Filters live in the address bar (?live=online&state=stuck…) so a view can
  // be bookmarked or sent to a teammate. This page only renders client-side
  // after the session check, so reading `window` here is safe.
  const [filters, setFilters] = useState<TenantFilters>(() =>
    typeof window === "undefined"
      ? DEFAULT_FILTERS
      : filtersFromSearch(window.location.search),
  );
  const [page, setPage] = useState(() =>
    typeof window === "undefined"
      ? 1
      : tenantPageFromSearch(window.location.search),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [stuckIds, setStuckIds] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<BusinessesPanel | null>(null);
  const [presencePayload, setPresencePayload] =
    useState<SaSupportPresencePayload | null>(null);
  const [presenceAt, setPresenceAt] = useState<number | null>(null);
  const [presenceFailed, setPresenceFailed] = useState(false);
  const [onlineSeries, setOnlineSeries] = useState<number[]>([]);
  const [arrivals, setArrivals] = useState<{ id: string; at: number }[]>([]);
  const [watchedIds, setWatchedIds] = useState<Set<string>>(() => new Set());
  const [chatBusyId, setChatBusyId] = useState<string | null>(null);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  // Tenant id → device mix; null until loaded, and left null if it fails so
  // the column says nothing rather than "no sign-ins".
  const [deviceSummary, setDeviceSummary] = useState<ReadonlyMap<
    string,
    SaTenantDeviceSummary
  > | null>(null);
  // Tenant id → receipt printer state (ADR 0065); null until loaded or on failure.
  const [printerSummary, setPrinterSummary] = useState<ReadonlyMap<
    string,
    SaPrinterSummary
  > | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const router = useRouter();
  const slugTouched = useRef(false);
  const copyTimer = useRef<number | null>(null);
  const loadedOnce = useRef(false);
  const rowsRef = useRef<SaBusinessRow[]>([]);
  const watchedRef = useRef<Set<string>>(new Set());
  const prevOnlineRef = useRef<Set<string> | null>(null);

  const reloadPresence = useCallback(async () => {
    try {
      const payload = await fetchSaSupportPresence();
      const at = Date.now();

      // Who came online since the last answer. The first answer is only the
      // baseline, so opening the page never announces everyone already on.
      const online = new Set<string>();
      buildPresenceIndex(payload).byId.forEach((live, id) => {
        if (live.online) online.add(id);
      });
      const before = prevOnlineRef.current;
      prevOnlineRef.current = online;
      if (before) {
        const joined = [...online].filter((id) => !before.has(id));
        if (joined.length > 0) {
          setArrivals((list) => [
            ...list.filter((item) => !joined.includes(item.id)),
            ...joined.map((id) => ({ id, at })),
          ]);
          const heard = joined.filter((id) => watchedRef.current.has(id));
          if (heard.length > 0) {
            for (const id of heard) {
              const name =
                rowsRef.current.find((row) => row.id === id)?.name ??
                "A tenant";
              showThemedSuccessToast(`${name} is online.`);
            }
            setWatchedIds((current) => {
              const next = new Set(current);
              heard.forEach((id) => next.delete(id));
              return next;
            });
          }
        }
      }

      setPresencePayload(payload);
      setPresenceAt(at);
      setPresenceFailed(false);
      setNow(at);
      setOnlineSeries((series) => [...series, payload.tenantsOnline].slice(-90));
    } catch {
      /* keep the last good snapshot; the live clock shows it going stale */
      setPresenceFailed(true);
    }
  }, []);

  const reloadDevices = useCallback(async () => {
    try {
      const summary = await fetchSaTenantDeviceSummary(DEVICE_SUMMARY_DAYS);
      setDeviceSummary(new Map(summary.map((row) => [row.businessId, row])));
    } catch {
      setDeviceSummary(null);
    }
  }, []);

  const reloadPrinters = useCallback(async () => {
    try {
      const summary = await fetchSaPrinterSummary(PRINTER_SUMMARY_DAYS);
      setPrinterSummary(new Map(summary.map((row) => [row.businessId, row])));
    } catch {
      setPrinterSummary(null);
    }
  }, []);

  const reload = useCallback(async () => {
    setLoadError("");
    if (loadedOnce.current) setRefreshing(true);
    else setLoading(true);
    try {
      const [tenants, stuck] = await Promise.all([
        fetchAllSaBusinesses(100),
        fetchSaEmailRecipients({ segment: "stuck_signup" }, 0, 500).catch(
          () => ({
            rows: [] as { businessId: string }[],
            total: 0,
          }),
        ),
      ]);
      setRows(tenants);
      setStuckIds(new Set(stuck.rows.map((row) => row.businessId)));
      setNow(Date.now());
      void reloadPresence();
      void reloadDevices();
      void reloadPrinters();
    } catch (e) {
      setLoadError(
        e instanceof Error ? e.message : "Could not load businesses.",
      );
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [reloadPresence, reloadDevices, reloadPrinters]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Who is on the app: open realtime sockets, same source as Support. Polls
  // while the tab is visible and catches up the moment it is shown again.
  useEffect(() => {
    void reloadPresence();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void reloadPresence();
    }, 10_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reloadPresence();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reloadPresence]);

  // Browser back often restores this page from bfcache with stale rows.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void reload();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && loadedOnce.current) {
        void reload();
      }
    };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    const apply = () => {
      const next = panelFromHash(window.location.hash);
      if (next) setSelected(next);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    watchedRef.current = watchedIds;
  }, [watchedIds]);

  // Mirror the filters into the address bar without adding history entries.
  useEffect(() => {
    const params = new URLSearchParams(filtersToSearch(filters));
    if (page > 1) params.set("page", String(page));
    const query = params.toString();
    const { pathname, search, hash } = window.location;
    const next = `${pathname}${query ? `?${query}` : ""}${hash}`;
    if (next !== `${pathname}${search}${hash}`) {
      window.history.replaceState(null, "", next);
    }
  }, [filters, page]);

  const presenceIndex = useMemo(
    () =>
      presencePayload ? buildPresenceIndex(presencePayload) : EMPTY_PRESENCE,
    [presencePayload],
  );
  const filterContext = useMemo(
    () => ({ stuckIds, presence: presenceIndex, now }),
    [stuckIds, presenceIndex, now],
  );
  const counts = useMemo(
    () => segmentCounts(rows, filterContext),
    [rows, filterContext],
  );
  const visibleRows = useMemo(
    () =>
      sortTenants(
        filterTenants(rows, filters, filterContext),
        filters.sort,
        filterContext,
      ),
    [rows, filters, filterContext],
  );
  const pagination = useMemo(
    () => paginateTenants(visibleRows, page),
    [visibleRows, page],
  );
  useEffect(() => {
    // A filter, refresh or presence change can remove the leaf you were on.
    // Wait for the first load: an empty list before it settles is not a
    // reason to throw away a page number from a shared link.
    if (!loadedOnce.current) return;
    if (pagination.page !== page) setPage(pagination.page);
  }, [loading, pagination.page, page]);
  const onlineIds = useMemo(
    () =>
      rows
        .filter((row) => presenceOf(presenceIndex, row.id).online)
        .map((row) => row.id),
    [rows, presenceIndex],
  );
  const recentArrivals = useMemo<TenantArrival[]>(() => {
    const byId = new Map(rows.map((row) => [row.id, row] as const));
    return arrivals
      .flatMap((item) => {
        const row = byId.get(item.id);
        return row && now - item.at < ARRIVAL_LISTED_MS
          ? [{ id: item.id, name: row.name, at: item.at }]
          : [];
      })
      .sort((a, b) => b.at - a.at);
  }, [arrivals, rows, now]);
  const arrivedIds = useMemo(
    () =>
      new Set(
        recentArrivals
          .filter((item) => now - item.at < ARRIVAL_HIGHLIGHT_MS)
          .map((item) => item.id),
      ),
    [recentArrivals, now],
  );

  const updateFilters = useCallback((patch: Partial<TenantFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }, []);
  // Clearing filters leaves the chosen sort order alone.
  const resetFilters = useCallback(() => {
    setFilters((current) => ({ ...DEFAULT_FILTERS, sort: current.sort }));
    setPage(1);
  }, []);

  const tiers = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) {
      const value = row.subscriptionTier.trim();
      if (value) set.add(value);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const selectedBusiness =
    selected?.kind === "business"
      ? (rows.find((r) => r.id === selected.id) ?? null)
      : null;

  const onCreate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setFormError("");
    setBusy(true);
    const payload: CreateSaBusinessPayload = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      currency: currency.trim() || undefined,
      countryCode: countryCode.trim().toUpperCase() || undefined,
      timezone: timezone.trim() || undefined,
      subscriptionTier: tier.trim() || undefined,
      primaryDomain: primaryDomain.trim() || undefined,
    };
    try {
      await createSaBusiness(payload);
      setName("");
      setSlug("");
      setPrimaryDomain("");
      slugTouched.current = false;
      await reload();
      setSelected(null);
      showThemedSuccessToast("Tenant created.");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Create failed.");
    } finally {
      setBusy(false);
    }
  };

  async function copyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      /* ignore */
    }
  }

  const performDeleteTenant = async (b: SaBusinessRow) => {
    setDeleteError("");
    setDeletingId(b.id);
    try {
      await deleteSaBusiness(b.id);
      setSelectedIds((prev) => prev.filter((id) => id !== b.id));
      if (selected?.kind === "business" && selected.id === b.id) {
        setSelected(null);
      }
      showThemedSuccessToast(`Tenant “${b.name}” removed.`);
      await reload();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Delete failed.";
      setDeleteError(message);
      showThemedErrorToast(message);
    } finally {
      setDeletingId(null);
    }
  };

  const performBlockTenant = async (b: SaBusinessRow) => {
    if (blockingId) return;
    setDeleteError("");
    setBlockingId(b.id);
    try {
      const blocked = await blockSaBusiness(b.id);
      setRows((prev) =>
        prev.map((row) => (row.id === b.id ? { ...row, ...blocked } : row)),
      );
      showThemedSuccessToast(
        `${b.name} is blocked. Its shop name and owner contact details can no longer be used to sign up.`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not block this tenant.";
      setDeleteError(message);
      showThemedErrorToast(message);
    } finally {
      setBlockingId(null);
    }
  };

  const onBlockTenant = (b: SaBusinessRow) => {
    showThemedConfirmToast({
      id: `block-sa-business-${b.id}`,
      title: `Permanently block “${b.name}”?`,
      description:
        "This turns the shop off and signs everyone out. The shop name, owner emails and owner phone numbers are blacklisted and can never sign up again, even for a new shop. This cannot be undone from the console.",
      confirmLabel: "Block permanently",
      confirmVariant: "destructive",
      onConfirm: () => performBlockTenant(b),
    });
  };

  const performActivate = async (b: SaBusinessRow) => {
    if (activatingId) return;
    setActivatingId(b.id);
    try {
      await reactivateSaBusinessSubscription(b.id);
      setRows((prev) =>
        prev.map((row) =>
          row.id === b.id
            ? {
                ...row,
                tenantStatus: "ACTIVE",
                subscriptionBillingStatus: "ACTIVE",
              }
            : row,
        ),
      );
      showThemedSuccessToast(`${b.name} is active again.`);
    } catch (err) {
      showThemedErrorToast(
        err instanceof Error ? err.message : "Could not activate this tenant.",
      );
    } finally {
      setActivatingId(null);
    }
  };

  const onActivateTenant = (b: SaBusinessRow) => {
    showThemedConfirmToast({
      id: `activate-sa-business-${b.id}`,
      title: `Activate “${b.name}”?`,
      description:
        "Sign-in and the storefront come back on. If the paid period has already ended, this starts a new 30-day period.",
      confirmLabel: "Activate",
      confirmVariant: "default",
      onConfirm: () => performActivate(b),
    });
  };

  const onDeleteTenant = (b: SaBusinessRow) => {
    showThemedConfirmToast({
      id: `delete-sa-business-${b.id}`,
      title: `Remove tenant “${b.name}”?`,
      description: `Slug: ${b.slug}. This archives the business and all users under it. It cannot be undone from the console.`,
      confirmLabel: "Remove tenant",
      onConfirm: () => performDeleteTenant(b),
    });
  };

  const toggleSelected = (id: string, checked: boolean) => {
    setSelectedIds((prev) =>
      checked
        ? prev.includes(id)
          ? prev
          : [...prev, id]
        : prev.filter((item) => item !== id),
    );
  };

  const selectPage = (checked: boolean) => {
    const ids = pagination.rows.map((row) => row.id);
    setSelectedIds((prev) =>
      checked
        ? [...new Set([...prev, ...ids])]
        : prev.filter((id) => !ids.includes(id)),
    );
  };

  // "Tell me when they come online": a notice fires once, on their next arrival.
  const toggleWatch = (row: SaBusinessRow) => {
    const watching = watchedIds.has(row.id);
    setWatchedIds((current) => {
      const next = new Set(current);
      if (watching) next.delete(row.id);
      else next.add(row.id);
      return next;
    });
    if (!watching) {
      showThemedSuccessToast(
        `Watching ${row.name}. You will get a notice when they come online.`,
      );
    }
  };

  const onMessageTenant = async (b: SaBusinessRow) => {
    if (chatBusyId) return;
    setChatBusyId(b.id);
    try {
      const detail = await ensureSaTenantSupportThread(b.id);
      const conversationId = detail.conversation?.id?.trim();
      if (!conversationId) {
        throw new Error("Could not open the support thread.");
      }
      router.push(
        `${APP_ROUTES.superAdminSupport}?c=${encodeURIComponent(conversationId)}`,
      );
    } catch (err) {
      showThemedErrorToast(
        err instanceof Error
          ? err.message
          : "Could not start a chat with this tenant.",
      );
      setChatBusyId(null);
    }
  };

  const selectedLive = selectedBusiness
    ? presenceOf(presenceIndex, selectedBusiness.id)
    : null;
  const selectedLiveText = selectedLive
    ? selectedLive.online
      ? `Online${selectedLive.sessions > 0 ? ` · ${selectedLive.sessions} live` : ""}${selectedLive.onSupport ? " · on support" : ""}`
      : selectedLive.lastSeenAt
        ? `Seen ${formatAgo(selectedLive.lastSeenAt, now)}`
        : "Offline"
    : "—";
  const selectedWhatsapp = selectedBusiness
    ? whatsappHref(selectedBusiness.ownerPhone)
    : null;

  const modalBody =
    selected?.kind === "create" ? (
      <form
        id="sa-create-tenant"
        className="space-y-6"
        onSubmit={(e) => void onCreate(e)}
      >
        <section className="space-y-4">
          <div>
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
              Shop identity
            </h3>
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
              The name customers see and the address they use to reach the shop.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="sa-new-name" className={FIELD_LABEL}>
              Name
            </Label>
            <Input
              id="sa-new-name"
              className={FIELD_INPUT}
              value={name}
              onChange={(ev) => {
                const next = ev.target.value;
                setName(next);
                if (!slugTouched.current) setSlug(slugifyName(next));
              }}
              autoComplete="off"
              autoFocus
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sa-new-slug" className={FIELD_LABEL}>
              Slug
            </Label>
            <Input
              id="sa-new-slug"
              className={FIELD_INPUT}
              value={slug}
              onChange={(ev) => {
                slugTouched.current = true;
                setSlug(ev.target.value);
              }}
              placeholder="acme-kiosk"
              pattern="[a-zA-Z0-9-]+"
              required
            />
            {slug.trim() ? (
              <p className="font-mono text-[11px] text-muted-foreground">
                {slugDerivedShopUrl(slug)}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="sa-new-domain" className={FIELD_LABEL}>
              Custom domain{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Input
              id="sa-new-domain"
              className={FIELD_INPUT}
              value={primaryDomain}
              onChange={(ev) => setPrimaryDomain(ev.target.value)}
              placeholder="shop.acme.co.ke"
            />
          </div>
        </section>

        <section className="space-y-4 border-t border-border/60 pt-5">
          <div>
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
              Regional defaults
            </h3>
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
              These can be changed later from the tenant’s manage page.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="sa-new-currency" className={FIELD_LABEL}>
                Currency
              </Label>
              <Input
                id="sa-new-currency"
                className={FIELD_INPUT}
                value={currency}
                onChange={(ev) => setCurrency(ev.target.value)}
                maxLength={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sa-new-country" className={FIELD_LABEL}>
                Country
              </Label>
              <Input
                id="sa-new-country"
                className={FIELD_INPUT}
                value={countryCode}
                onChange={(ev) => setCountryCode(ev.target.value)}
                maxLength={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sa-new-tz" className={FIELD_LABEL}>
                Timezone
              </Label>
              <Input
                id="sa-new-tz"
                className={FIELD_INPUT}
                value={timezone}
                onChange={(ev) => setTimezone(ev.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sa-new-tier" className={FIELD_LABEL}>
                Tier
              </Label>
              <Input
                id="sa-new-tier"
                className={FIELD_INPUT}
                value={tier}
                onChange={(ev) => setTier(ev.target.value)}
              />
            </div>
          </div>
        </section>
        {formError ? (
          <DashboardFeedback
            kind="error"
            text={formError}
            className="rounded-[12px]"
          />
        ) : null}
      </form>
    ) : selectedBusiness ? (
      <div className="space-y-6">
        {selectedBusiness.blockedAt ? (
          <div className="flex items-start gap-2.5 border-b border-border/60 pb-4">
            <Ban className="mt-0.5 size-4 shrink-0 text-[#A55237]" aria-hidden />
            <div>
              <p className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
                Permanently blocked
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                This shop is off, its sessions are revoked, and its name plus
                owner contacts cannot be used to sign up again.
              </p>
            </div>
          </div>
        ) : isSuspendedTenant(selectedBusiness) ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
                Billing hold
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                Sign-in and the storefront are paused.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-8 rounded-[10px] border-[#1a3328]/20 bg-[#f4f9f6] px-3 text-[12px] font-semibold text-[#1a3328] hover:bg-[#eaf3ee] hover:text-[#1a3328]"
              disabled={activatingId !== null}
              onClick={() => onActivateTenant(selectedBusiness)}
            >
              {activatingId === selectedBusiness.id
                ? "Activating…"
                : "Activate"}
            </Button>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-9 justify-start gap-2 rounded-[10px] border-border/80 bg-white px-3 text-[12.5px] font-medium"
            disabled={chatBusyId !== null}
            onClick={() => void onMessageTenant(selectedBusiness)}
          >
            {chatBusyId === selectedBusiness.id ? (
              <RefreshCw className="size-3.5 animate-spin" />
            ) : (
              <MessagesSquare className="size-3.5" />
            )}
            Message
          </Button>
          {selectedWhatsapp ? (
            <Button
              type="button"
              variant="outline"
              className="h-9 justify-start gap-2 rounded-[10px] border-border/80 bg-white px-3 text-[12.5px] font-medium"
              asChild
            >
              <a
                href={selectedWhatsapp}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="size-3.5" />
                WhatsApp
              </a>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="h-9 justify-start gap-2 rounded-[10px] border-border/80 bg-white px-3 text-[12.5px] font-medium"
            asChild
          >
            <a
              href={slugDerivedShopUrl(selectedBusiness.slug)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink className="size-3.5" />
              Open shop
            </a>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-9 justify-start gap-2 rounded-[10px] border-border/80 bg-white px-3 text-[12.5px] font-medium"
            asChild
          >
            <Link href={`${tenantManageHref(selectedBusiness)}#sa-subscription`}>
              <CreditCard className="size-3.5" />
              Plan & billing
            </Link>
          </Button>
        </div>

        <dl className="grid grid-cols-2 gap-x-5 gap-y-4">
          {(
            [
              [
                "Owner",
                selectedBusiness.ownerName?.trim() ||
                  selectedBusiness.ownerEmail?.trim() ||
                  "—",
              ],
              ["Email", selectedBusiness.ownerEmail?.trim() || "—"],
              ["Phone", selectedBusiness.ownerPhone?.trim() || "—"],
              ["Plan", selectedBusiness.subscriptionTier],
              ["Live", selectedLiveText],
              ["Joined", formatTenantDateTime(selectedBusiness.createdAt)],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[11px] font-medium text-[#8a8a8a]">
                {label}
              </dt>
              <dd className="mt-1 break-words text-[13px] font-medium text-foreground">
                {label === "Plan" ? (
                  <span className="capitalize">{value}</span>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
          <div className="col-span-2 min-w-0">
            <dt className="text-[11px] font-medium text-[#8a8a8a]">ID</dt>
            <dd className="mt-1 flex min-w-0 items-start gap-1.5">
              <code className="min-w-0 break-all font-mono text-[11px] leading-relaxed text-[#5c5c5c]">
                {selectedBusiness.id}
              </code>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 shrink-0 rounded-[8px] px-1.5"
                onClick={() => void copyId(selectedBusiness.id)}
                aria-label="Copy tenant ID"
              >
                {copiedId === selectedBusiness.id ? (
                  <Check className="size-3.5" />
                ) : (
                  <Copy className="size-3.5" />
                )}
              </Button>
            </dd>
          </div>
        </dl>

        <div className="space-y-3 border-t border-border/60 pt-5">
          <div>
            <p className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
              Permanent actions
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
              These cannot be undone from the console.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!selectedBusiness.blockedAt ? (
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-1.5 rounded-[10px] border-[#A55237]/25 bg-white px-3 text-[12.5px] font-medium text-[#9a2e16] hover:border-[#A55237]/40 hover:bg-[#fdf7f4] hover:text-[#9a2e16]"
                disabled={blockingId !== null || deletingId !== null}
                onClick={() => onBlockTenant(selectedBusiness)}
              >
                {blockingId === selectedBusiness.id ? (
                  <RefreshCw className="size-3.5 animate-spin" />
                ) : (
                  <Ban className="size-3.5" />
                )}
                {blockingId === selectedBusiness.id
                  ? "Blocking…"
                  : "Block permanently"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="h-9 gap-1.5 rounded-[10px] border-[#A55237]/25 bg-white px-3 text-[12.5px] font-medium text-[#9a2e16] hover:border-[#A55237]/40 hover:bg-[#fdf7f4] hover:text-[#9a2e16]"
              disabled={deletingId !== null || blockingId !== null}
              onClick={() => onDeleteTenant(selectedBusiness)}
            >
              {deletingId === selectedBusiness.id ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              Remove tenant
            </Button>
          </div>
        </div>
      </div>
    ) : (
      <p className="text-[13px] text-muted-foreground">
        Tenant not in this list. Refresh and try again.
      </p>
    );

  const modalFooter =
    selected?.kind === "create" ? (
      <Button
        type="submit"
        form="sa-create-tenant"
        className={PRIMARY_BTN}
        disabled={busy}
      >
        {busy ? "Creating…" : "Create"}
      </Button>
    ) : selectedBusiness ? (
      <Button type="button" className={PRIMARY_BTN} asChild>
        <Link href={tenantManageHref(selectedBusiness)}>Manage</Link>
      </Button>
    ) : undefined;

  return (
    <>
      <BusinessesTheatre
        rows={pagination.rows}
        totalCount={rows.length}
        matchedCount={visibleRows.length}
        page={pagination.page}
        pageCount={pagination.pageCount}
        onPageChange={setPage}
        counts={counts}
        stuckIds={stuckIds}
        onlineIds={onlineIds}
        presence={presenceIndex}
        presenceAt={presenceAt}
        presenceFailed={presenceFailed}
        onlineSeries={onlineSeries}
        arrivals={recentArrivals}
        arrivedIds={arrivedIds}
        watchedIds={watchedIds}
        onToggleWatch={toggleWatch}
        activatingId={activatingId}
        onActivate={onActivateTenant}
        deviceSummary={deviceSummary}
        printerSummary={printerSummary}
        now={now}
        filters={filters}
        onFiltersChange={updateFilters}
        onResetFilters={resetFilters}
        tiers={tiers}
        loading={loading}
        refreshing={refreshing}
        onRefresh={() => void reload()}
        loadError={loadError}
        deleteError={deleteError}
        selectedIds={selectedIds}
        onToggleSelected={toggleSelected}
        onSelectPage={selectPage}
        onSelectedIdsChange={setSelectedIds}
        selected={selected}
        selectedBusiness={selectedBusiness}
        onSelect={setSelected}
        onClearSelection={() => {
          setSelected(null);
          setFormError("");
          slugTouched.current = false;
        }}
        modalBody={modalBody}
        modalFooter={modalFooter}
      />
      <p className="sr-only" aria-live="polite">
        {copiedId ? "Tenant ID copied to clipboard." : ""}
      </p>
    </>
  );
}
