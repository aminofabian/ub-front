"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  Link2,
  PackagePlus,
  PencilLine,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Truck,
  UserPlus,
  UserRoundPen,
  Wallet,
} from "lucide-react";

import {
  DashboardAccessDenied,
  DashboardFeedback,
  DashboardLoading,
  dashboardInputClass,
} from "@/components/dashboard-page-ui";
import { FormDrawer, FormDrawerFields } from "@/components/form-drawer";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import { APP_ROUTES } from "@/lib/config";
import { ONBOARDING_TARGETS } from "@/lib/onboarding-tour";
import { SupplierDisplayName } from "@/components/suppliers/supplier-display-name";
import { toast } from "sonner";
import {
  addItemSupplierLink,
  createSupplier,
  createSupplierContact,
  deleteItemSupplierLink,
  deleteSupplier,
  deleteSupplierContact,
  fetchSupplierById,
  fetchSupplierContacts,
  fetchSupplierItemLinks,
  fetchSuppliersPage,
  fetchOpenSupplierInvoices,
  patchSupplier,
  patchSupplierContact,
  postItemSupplierLinkSetPrimary,
  type CreateSupplierContactPayload,
  type CreateSupplierPayload,
  type SupplierContactRecord,
  type SupplierItemLinkRecord,
  type SupplierPurchaseHistoryOrderRecord,
  type SupplierRecord,
} from "@/lib/api";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  canLinkSupplierProducts,
  canWriteSuppliers,
} from "@/lib/supplier-access";
import { cn } from "@/lib/utils";
import type {
  MarketplaceAttachResult,
  SupplierDuplicateMatch,
} from "@/lib/marketplace-api";

import { SupplierCatalogColumn } from "./_components/SupplierCatalogColumn";
import { SupplierSupplyInvoicePanel } from "./_components/SupplierSupplyInvoicePanel";
import { SupplierEditColumn } from "./_components/SupplierEditColumn";
import {
  EMPTY_SUPPLIER_PROFILE,
  SupplierProfileFields,
  supplierRecordToProfileDraft,
  type SupplierProfileDraft,
} from "./_components/supplier-profile-shared";
import { NewSupplierForm } from "./_components/NewSupplierForm";
import { SupplierAttachReport } from "./_components/SupplierAttachReport";
import { SupplierAttachStep } from "./_components/SupplierAttachStep";
import {
  describeAttachResult,
  hasAttachReport,
} from "./_components/supplier-attach";
import { SupplierContactForm } from "./_components/SupplierContactForm";
import {
  SupDrawerFooter,
  SupMobileSelectionBar,
} from "./_components/supplier-layout-primitives";
import { SupplierPageHeader } from "./_components/SupplierPageHeader";
import { SupplierPageLayout } from "./_components/supplier-page-layout";
import { SupplierWorkspaceEmpty } from "./_components/SupplierWorkspaceEmpty";
import { AdvanceDepositDrawer } from "../supplies/_components/advance-deposit-drawer";
import { NewSupplyDrawer } from "../supplies/_components/new-supply-drawer";
import {
  HAIRLINE,
  ROSTER,
  supBtnPrimary,
  supChipActive,
  supChipIdle,
  supPanelHeader,
  supPanelHeaderIcon,
  supWorkspaceShell,
} from "./_components/supplier-ui-tokens";
import { VirtualizedSupplierList } from "./_components/VirtualizedSupplierList";

function nairobiDate(offsetDays = 0): string {
  const shifted = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(shifted);
}

function readSupplierMarkup(raw: string): { error?: string; value?: number } {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) {
    return { error: "Markup must be zero or more." };
  }
  return { value: n };
}

const EMPTY_CONTACT_DRAFT: CreateSupplierContactPayload = {
  name: "",
  roleLabel: "",
  email: "",
  phone: "",
};

/** Start a purchase order with this supplier already picked. */
function newOrderHref(supplierId: string): string {
  return `${APP_ROUTES.orderNew}?sid=${encodeURIComponent(supplierId)}`;
}

export default function SuppliersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    me,
    business,
    loading,
    branchId: headerBranchId,
    canPathBWrite,
    canViewSuppliers,
    canViewCategories,
    canViewMarketplace,
  } = useDashboard();
  const stockBranchId = headerBranchId?.trim() || undefined;
  const canRead = hasPermission(me?.permissions, Permission.SuppliersRead);
  const canWrite = canWriteSuppliers(me, business);
  const canOpenNewSupply =
    canPathBWrite && canViewSuppliers && canViewCategories;
  const canDeposit = hasPermission(
    me?.permissions,
    Permission.PurchasingPaymentWrite,
  );
  const canOrder = hasPermission(
    me?.permissions,
    Permission.PurchasingPathAWrite,
  );
  const canReadCatalog = hasPermission(
    me?.permissions,
    Permission.CatalogItemsRead,
  );
  const canLinkProducts = canLinkSupplierProducts(me, business);
  const canConnectMarketplace = hasPermission(
    me?.permissions,
    Permission.MarketplaceSuppliersConnect,
  );

  const selectionRef = useRef<string | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    kind: "error" | "success";
  } | null>(null);
  const [rows, setRows] = useState<SupplierRecord[]>([]);
  const [listTotalElements, setListTotalElements] = useState(0);
  const [listLast, setListLast] = useState(true);
  const [listLoadingInitial, setListLoadingInitial] = useState(false);
  const [listLoadingMore, setListLoadingMore] = useState(false);
  const nextListPageRef = useRef(0);
  const [listSearch, setListSearch] = useState("");
  const [debouncedListSearch, setDebouncedListSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [rosterLens, setRosterLens] = useState<"" | "owed">("");
  const [owedById, setOwedById] = useState<Map<string, number> | null>(null);
  const [dueThisWeek, setDueThisWeek] = useState(0);
  const [statusCounts, setStatusCounts] = useState<{
    all: number;
    inactive: number;
    blocked: number;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupplierRecord | null>(null);
  const [contacts, setContacts] = useState<SupplierContactRecord[]>([]);
  const [patchDraft, setPatchDraft] = useState<SupplierProfileDraft>(
    EMPTY_SUPPLIER_PROFILE,
  );
  const [createDraft, setCreateDraft] = useState<SupplierProfileDraft>(
    EMPTY_SUPPLIER_PROFILE,
  );
  const [lookupSupplierNumber, setLookupSupplierNumber] = useState("");
  const [createIdentityConflict, setCreateIdentityConflict] =
    useState<SupplierDuplicateMatch | null>(null);
  /** An existing supplier picked from the suggestions; shows the product step. */
  const [attachCandidate, setAttachCandidate] =
    useState<SupplierDuplicateMatch | null>(null);
  /** What happened to each product, shown in the drawer once the supplier is added. */
  const [attachReport, setAttachReport] = useState<{
    result: MarketplaceAttachResult;
    requested: number | null;
    topUp: boolean;
  } | null>(null);
  const [contactDraft, setContactDraft] =
    useState<CreateSupplierContactPayload>(EMPTY_CONTACT_DRAFT);
  const [itemLinks, setItemLinks] = useState<SupplierItemLinkRecord[]>([]);
  const [linksBusy, setLinksBusy] = useState(false);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [newSupplyOpen, setNewSupplyOpen] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const currency = business?.currency?.trim() || "KES";
  const [selectedInvoice, setSelectedInvoice] =
    useState<SupplierPurchaseHistoryOrderRecord | null>(null);
  const [invoiceDrawerOpen, setInvoiceDrawerOpen] = useState(false);
  const [purchaseHistoryKey, setPurchaseHistoryKey] = useState(0);
  const [isLg, setIsLg] = useState(false);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [catalogDrawerOpen, setCatalogDrawerOpen] = useState(false);
  const [profileEditDrawerOpen, setProfileEditDrawerOpen] = useState(false);
  const [contactDrawerOpen, setContactDrawerOpen] = useState(false);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [deletingContactId, setDeletingContactId] = useState<string | null>(
    null,
  );
  const [deletingSupplierId, setDeletingSupplierId] = useState<string | null>(
    null,
  );
  const skipCreateDrawerResetAfterCreate = useRef(false);

  const resetCreateDraft = useCallback(() => {
    setCreateDraft({ ...EMPTY_SUPPLIER_PROFILE });
    setLookupSupplierNumber("");
    setCreateIdentityConflict(null);
  }, []);

  const onCreateDrawerOpenChange = (open: boolean) => {
    if (!open) {
      setAttachCandidate(null);
      setAttachReport(null);
      if (skipCreateDrawerResetAfterCreate.current) {
        skipCreateDrawerResetAfterCreate.current = false;
      } else {
        resetCreateDraft();
      }
    }
    setCreateDrawerOpen(open);
  };

  useEffect(() => {
    const id = window.setTimeout(
      () => setDebouncedListSearch(listSearch.trim()),
      280,
    );
    return () => window.clearTimeout(id);
  }, [listSearch]);

  useEffect(() => {
    if (!canWrite) return;
    const wantsCreate =
      searchParams.get("onboarding") === "create-supplier" ||
      searchParams.get("new") === "1";
    if (wantsCreate) {
      setCreateDrawerOpen(true);
    }
  }, [searchParams, canWrite]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === "/" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const t = event.target;
        if (
          t instanceof HTMLInputElement ||
          t instanceof HTMLTextAreaElement ||
          t instanceof HTMLSelectElement
        ) {
          return;
        }
        event.preventDefault();
        document.getElementById("supplier-directory-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const canReadPayables = hasPermission(
    me?.permissions,
    Permission.PurchasingPaymentRead,
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchSuppliersPage({ page: 0, size: 1 }),
      fetchSuppliersPage({ page: 0, size: 1, status: "inactive" }),
      fetchSuppliersPage({ page: 0, size: 1, status: "blocked" }),
    ])
      .then(([all, inactive, blocked]) => {
        if (cancelled) return;
        setStatusCounts({
          all: all.totalElements,
          inactive: inactive.totalElements,
          blocked: blocked.totalElements,
        });
      })
      .catch(() => {
        if (!cancelled) setStatusCounts(null);
      });
    return () => {
      cancelled = true;
    };
  }, [rows.length]);

  useEffect(() => {
    if (!canReadPayables) {
      setOwedById(new Map());
      setDueThisWeek(0);
      return;
    }
    let cancelled = false;
    const today = nairobiDate(0);
    const nextWeek = nairobiDate(7);
    void fetchOpenSupplierInvoices()
      .then((invoices) => {
        if (cancelled) return;
        const map = new Map<string, number>();
        let due = 0;
        for (const invoice of invoices) {
          const open = Number(invoice.openBalance);
          if (Number.isFinite(open) && open > 0.009) {
            map.set(invoice.supplierId, (map.get(invoice.supplierId) ?? 0) + open);
          }
          const dueDate = invoice.dueDate?.slice(0, 10);
          if (dueDate && dueDate >= today && dueDate < nextWeek) due += 1;
        }
        setOwedById(map);
        setDueThisWeek(due);
      })
      .catch(() => {
        if (!cancelled) {
          setOwedById(new Map());
          setDueThisWeek(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [canReadPayables]);

  const directoryRows = useMemo(
    () =>
      rosterLens === "owed"
        ? rows.filter((row) => (owedById?.get(row.id) ?? 0) > 0.009)
        : rows,
    [rows, rosterLens, owedById],
  );

  const refreshFullDirectory = useCallback(async () => {
    setListLoadingInitial(true);
    setFeedback(null);
    nextListPageRef.current = 0;
    try {
      const page = await fetchSuppliersPage({
        search: debouncedListSearch || undefined,
        status: statusFilter.trim() || undefined,
        page: 0,
        size: 80,
      });
      setRows(page.content);
      setListTotalElements(page.totalElements);
      setListLast(page.last);
      nextListPageRef.current = page.last ? 0 : 1;
    } catch (error) {
      setFeedback({
        text:
          error instanceof Error ? error.message : "Failed to load suppliers.",
        kind: "error",
      });
    } finally {
      setListLoadingInitial(false);
    }
  }, [debouncedListSearch, statusFilter]);

  const loadMoreDirectory = useCallback(async () => {
    if (
      listLast ||
      listLoadingMore ||
      listLoadingInitial ||
      nextListPageRef.current <= 0
    ) {
      return;
    }
    setListLoadingMore(true);
    try {
      const pagen = nextListPageRef.current;
      const page = await fetchSuppliersPage({
        search: debouncedListSearch || undefined,
        status: statusFilter.trim() || undefined,
        page: pagen,
        size: 80,
      });
      setRows((prev) => [...prev, ...page.content]);
      setListLast(page.last);
      nextListPageRef.current = page.last ? 0 : pagen + 1;
    } catch (error) {
      setFeedback({
        text:
          error instanceof Error
            ? error.message
            : "Failed to load more suppliers.",
        kind: "error",
      });
    } finally {
      setListLoadingMore(false);
    }
  }, [
    listLast,
    listLoadingMore,
    listLoadingInitial,
    debouncedListSearch,
    statusFilter,
  ]);

  useEffect(() => {
    const mqLg = window.matchMedia("(min-width: 1024px)");
    const sync = () => {
      setIsLg(mqLg.matches);
    };
    sync();
    mqLg.addEventListener("change", sync);
    return () => {
      mqLg.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    if (!detail) {
      setEditDrawerOpen(false);
      setCatalogDrawerOpen(false);
      setProfileEditDrawerOpen(false);
      setContactDrawerOpen(false);
      setEditingContactId(null);
      setContactDraft(EMPTY_CONTACT_DRAFT);
      setSelectedInvoice(null);
      setInvoiceDrawerOpen(false);
    }
  }, [detail]);

  const openAddContactDrawer = useCallback(() => {
    setEditingContactId(null);
    setContactDraft(EMPTY_CONTACT_DRAFT);
    setContactDrawerOpen(true);
  }, []);

  const openEditContactDrawer = useCallback(
    (contact: SupplierContactRecord) => {
      setEditingContactId(contact.id);
      setContactDraft({
        name: contact.name ?? "",
        roleLabel: contact.roleLabel ?? "",
        email: contact.email ?? "",
        phone: contact.phone ?? "",
      });
      setContactDrawerOpen(true);
    },
    [],
  );

  const onContactDrawerOpenChange = useCallback((open: boolean) => {
    setContactDrawerOpen(open);
    if (!open) {
      setEditingContactId(null);
      setContactDraft(EMPTY_CONTACT_DRAFT);
    }
  }, []);

  const onDeleteContact = useCallback(
    (contact: SupplierContactRecord) => {
      if (!selectedId || !canWrite) return;
      const label =
        contact.name?.trim() || contact.phone?.trim() || "this contact";
      showThemedConfirmToast({
        id: `delete-supplier-contact-${contact.id}`,
        title: `Delete contact “${label}”?`,
        description:
          "They will be removed from this supplier. This cannot be undone.",
        confirmLabel: "Delete",
        onConfirm: async () => {
          setDeletingContactId(contact.id);
          try {
            await deleteSupplierContact(selectedId, contact.id);
            setContacts(await fetchSupplierContacts(selectedId));
            if (editingContactId === contact.id) {
              onContactDrawerOpenChange(false);
            }
            toast.success("Contact deleted.");
          } catch (e) {
            toast.error(
              e instanceof Error ? e.message : "Could not delete contact.",
            );
          } finally {
            setDeletingContactId(null);
          }
        },
      });
    },
    [canWrite, editingContactId, onContactDrawerOpenChange, selectedId],
  );

  const handleSelectInvoice = useCallback(
    (order: SupplierPurchaseHistoryOrderRecord) => {
      setSelectedInvoice(order);
      setInvoiceDrawerOpen(true);
    },
    [],
  );

  useEffect(() => {
    if (isLg) {
      setEditDrawerOpen(false);
    }
  }, [isLg]);

  const refreshList = refreshFullDirectory;

  useEffect(() => {
    if (loading || !canRead) {
      return;
    }
    void refreshList();
  }, [loading, canRead, refreshList]);

  const onSelectSupplier = async (id: string) => {
    selectionRef.current = id;
    setSelectedId(id);
    setSelectedInvoice(null);
    setInvoiceDrawerOpen(false);
    setFeedback(null);
    try {
      const [d, c, links] = await Promise.all([
        fetchSupplierById(id),
        fetchSupplierContacts(id),
        canReadCatalog
          ? fetchSupplierItemLinks(id, { branchId: stockBranchId })
          : Promise.resolve([]),
      ]);
      if (selectionRef.current !== id) {
        return;
      }
      setDetail(d);
      setContacts(c);
      setItemLinks(links);
      setPatchDraft(supplierRecordToProfileDraft(d));
    } catch (error) {
      if (selectionRef.current === id) {
        setDetail(null);
        setContacts([]);
        setItemLinks([]);
        setFeedback({
          text:
            error instanceof Error ? error.message : "Failed to load supplier.",
          kind: "error",
        });
      }
    }
  };

  const onEditSupplierFromList = useCallback(
    async (id: string) => {
      if (!canWrite) return;
      await onSelectSupplier(id);
      setProfileEditDrawerOpen(true);
    },
    // onSelectSupplier closes over latest canReadCatalog / stockBranchId via render
    // eslint-disable-next-line react-hooks/exhaustive-deps -- select uses current scope
    [canWrite],
  );

  const onDeleteSupplierFromList = useCallback(
    (row: SupplierRecord) => {
      if (!canWrite) return;
      if (row.code?.trim() === "SYS-UNASSIGNED") {
        toast.error("Cannot delete the system unassigned supplier.");
        return;
      }
      showThemedConfirmToast({
        id: `delete-supplier-${row.id}`,
        title: `Delete supplier “${row.name}”?`,
        description:
          "They will be removed from the directory. This cannot be undone from here.",
        confirmLabel: "Delete",
        onConfirm: async () => {
          setDeletingSupplierId(row.id);
          try {
            await deleteSupplier(row.id);
            toast.success(`Deleted ${row.name}.`);
            if (selectedId === row.id) {
              selectionRef.current = null;
              setSelectedId(null);
              setDetail(null);
              setContacts([]);
              setItemLinks([]);
              setSelectedInvoice(null);
              setProfileEditDrawerOpen(false);
              setEditDrawerOpen(false);
            }
            await refreshFullDirectory();
          } catch (e) {
            toast.error(
              e instanceof Error ? e.message : "Could not delete supplier.",
            );
          } finally {
            setDeletingSupplierId(null);
          }
        },
      });
    },
    [canWrite, refreshFullDirectory, selectedId],
  );

  const onCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!createDraft.name.trim()) {
      return;
    }
    if (createIdentityConflict) {
      setFeedback({
        text: createIdentityConflict.matchReasons?.includes("email")
          ? `Email already belongs to “${createIdentityConflict.name ?? "an existing supplier"}”. Open them instead.`
          : `Phone already belongs to “${createIdentityConflict.name ?? "an existing supplier"}” (last 9 digits match). Open them instead.`,
        kind: "error",
      });
      return;
    }
    setFeedback(null);
    try {
      const codeTrim = createDraft.code.trim();
      const creditTermsRaw = createDraft.creditTermsDays.trim();
      let creditTermsDays: number | undefined;
      if (creditTermsRaw.length > 0) {
        const n = parseInt(creditTermsRaw, 10);
        if (!Number.isFinite(n) || n < 0) {
          setFeedback({
            text: "Credit terms must be a non-negative whole number.",
            kind: "error",
          });
          return;
        }
        creditTermsDays = n;
      }
      const creditLimitRaw = createDraft.creditLimit.trim();
      let creditLimit: number | undefined;
      if (creditLimitRaw.length > 0) {
        const n = Number(creditLimitRaw);
        if (!Number.isFinite(n) || n < 0) {
          setFeedback({
            text: "Credit limit must be a valid non-negative number.",
            kind: "error",
          });
          return;
        }
        creditLimit = n;
      }
      const markup = readSupplierMarkup(createDraft.markupPct);
      if (markup.error) {
        setFeedback({ text: markup.error, kind: "error" });
        return;
      }
      const vatTrim = createDraft.vatPin.trim();
      const payPrefTrim = createDraft.paymentMethodPreferred.trim();
      const body: CreateSupplierPayload = {
        name: createDraft.name.trim(),
        ...(codeTrim ? { code: codeTrim } : {}),
        supplierType: createDraft.supplierType.trim() || undefined,
        status: createDraft.status.trim() || undefined,
        notes: createDraft.notes.trim() || undefined,
        ...(vatTrim ? { vatPin: vatTrim } : {}),
        taxExempt: createDraft.taxExempt,
        ...(creditTermsDays != null ? { creditTermsDays } : {}),
        ...(creditLimit != null ? { creditLimit } : {}),
        ...(markup.value != null ? { defaultMarkupPct: markup.value } : {}),
        ...(payPrefTrim ? { paymentMethodPreferred: payPrefTrim } : {}),
        ...(createDraft.paymentDetails.trim()
          ? { paymentDetails: createDraft.paymentDetails.trim() }
          : {}),
        ...(createDraft.payoutType.trim()
          ? { payoutType: createDraft.payoutType.trim() }
          : {}),
        ...(createDraft.payoutType === "mobile_wallet" &&
        createDraft.payoutPhone.trim()
          ? { payoutPhone: createDraft.payoutPhone.trim() }
          : {}),
        ...(createDraft.payoutType === "till" &&
        createDraft.payoutTillNumber.trim()
          ? { payoutTillNumber: createDraft.payoutTillNumber.trim() }
          : {}),
        ...(createDraft.payoutType === "paybill" &&
        createDraft.payoutPaybillNumber.trim()
          ? {
              payoutPaybillNumber: createDraft.payoutPaybillNumber.trim(),
              payoutPaybillAccount:
                createDraft.payoutPaybillAccount.trim() || undefined,
            }
          : {}),
      };
      const created = await createSupplier(body);
      const contactPhone = createDraft.contactPhone.trim();
      const contactEmail = createDraft.contactEmail.trim();
      const contactName = createDraft.contactName.trim();
      if (contactPhone || contactEmail || contactName) {
        await createSupplierContact(created.id, {
          name: contactName || createDraft.name.trim(),
          phone: contactPhone || undefined,
          email: contactEmail || undefined,
          primaryContact: true,
        });
      }
      toast.success(`${created.name} created`, {
        description: created.supplierNumber
          ? `Global number ${created.supplierNumber}`
          : undefined,
      });
      setCreateDraft({ ...EMPTY_SUPPLIER_PROFILE });
      setLookupSupplierNumber("");
      await refreshList();
      await onSelectSupplier(created.id);
      skipCreateDrawerResetAfterCreate.current = true;
      setCreateDrawerOpen(false);
    } catch (error) {
      setFeedback({
        text: error instanceof Error ? error.message : "Create failed.",
        kind: "error",
      });
    }
  };

  /** The user picked an existing supplier and chose its products. */
  const onAttachedFromDrawer = async (
    result: MarketplaceAttachResult,
    requested: number | null,
    topUp: boolean,
  ) => {
    const summary = describeAttachResult(result, requested, { topUp });
    if (summary.tone === "warning") {
      toast.warning(summary.title, { description: summary.description });
    } else {
      toast.success(summary.title, { description: summary.description });
    }
    if (hasAttachReport(result)) {
      // Something was already in the shop, already linked or not added: keep the
      // drawer open on a report of each product instead of closing on it.
      setAttachReport({ result, requested, topUp });
    } else {
      resetCreateDraft();
      setAttachCandidate(null);
      setCreateDrawerOpen(false);
    }
    await refreshList();
    await onSelectSupplier(result.localSupplierId);
  };

  /** Done on the report: the supplier is already selected behind the drawer. */
  const closeAttachReport = () => {
    resetCreateDraft();
    setAttachCandidate(null);
    setAttachReport(null);
    setCreateDrawerOpen(false);
  };

  /** Leave "New supplier" to look at a supplier the shop already has. */
  const openSupplierFromDrawer = (id: string) => {
    resetCreateDraft();
    setAttachCandidate(null);
    setAttachReport(null);
    setCreateDrawerOpen(false);
    void onSelectSupplier(id);
  };

  const onPatchSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId || !patchDraft.name.trim()) {
      return;
    }
    setFeedback(null);
    try {
      const codeTrim = patchDraft.code.trim();
      const creditTermsRaw = patchDraft.creditTermsDays.trim();
      let creditTermsDays: number | undefined;
      if (creditTermsRaw.length > 0) {
        const n = parseInt(creditTermsRaw, 10);
        if (!Number.isFinite(n) || n < 0) {
          setFeedback({
            text: "Credit terms must be a non-negative whole number.",
            kind: "error",
          });
          return;
        }
        creditTermsDays = n;
      }
      const creditLimitRaw = patchDraft.creditLimit.trim();
      let creditLimit: number | undefined;
      if (creditLimitRaw.length > 0) {
        const n = Number(creditLimitRaw);
        if (!Number.isFinite(n) || n < 0) {
          setFeedback({
            text: "Credit limit must be a valid non-negative number.",
            kind: "error",
          });
          return;
        }
        creditLimit = n;
      }
      const markup = readSupplierMarkup(patchDraft.markupPct);
      if (markup.error) {
        setFeedback({ text: markup.error, kind: "error" });
        return;
      }
      const next = await patchSupplier(selectedId, {
        name: patchDraft.name.trim(),
        code: codeTrim.length > 0 ? codeTrim : "",
        supplierType: patchDraft.supplierType.trim() || undefined,
        status: patchDraft.status.trim() || undefined,
        notes: patchDraft.notes.trim(),
        vatPin: patchDraft.vatPin.trim(),
        taxExempt: patchDraft.taxExempt,
        ...(creditTermsDays != null ? { creditTermsDays } : {}),
        ...(creditLimit != null ? { creditLimit } : {}),
        ...(markup.value != null
          ? { defaultMarkupPct: markup.value }
          : { clearDefaultMarkup: true }),
        paymentMethodPreferred: patchDraft.paymentMethodPreferred.trim(),
        paymentDetails: patchDraft.paymentDetails.trim(),
        payoutType: patchDraft.payoutType.trim() || undefined,
        payoutPhone:
          patchDraft.payoutType === "mobile_wallet"
            ? patchDraft.payoutPhone.trim() || null
            : null,
        payoutTillNumber:
          patchDraft.payoutType === "till"
            ? patchDraft.payoutTillNumber.trim() || null
            : null,
        payoutPaybillNumber:
          patchDraft.payoutType === "paybill"
            ? patchDraft.payoutPaybillNumber.trim() || null
            : null,
        payoutPaybillAccount:
          patchDraft.payoutType === "paybill"
            ? patchDraft.payoutPaybillAccount.trim() || null
            : null,
      });
      setDetail(next);
      setPatchDraft(supplierRecordToProfileDraft(next));
      await refreshList();
      setProfileEditDrawerOpen(false);
      setFeedback({ text: "Supplier updated.", kind: "success" });
    } catch (error) {
      setFeedback({
        text: error instanceof Error ? error.message : "Update failed.",
        kind: "error",
      });
    }
  };

  const onSaveSupplierPayout = useCallback(
    async (input: {
      payoutType: "manual" | "mobile_wallet" | "till" | "paybill";
      payoutPhone: string | null;
      payoutTillNumber: string | null;
      payoutPaybillNumber: string | null;
      payoutPaybillAccount: string | null;
    }) => {
      if (!selectedId) return;
      try {
        const next = await patchSupplier(selectedId, {
          payoutType: input.payoutType,
          payoutPhone: input.payoutPhone,
          payoutTillNumber: input.payoutTillNumber,
          payoutPaybillNumber: input.payoutPaybillNumber,
          payoutPaybillAccount: input.payoutPaybillAccount,
        });
        setDetail(next);
        setPatchDraft(supplierRecordToProfileDraft(next));
        await refreshList();
        const label =
          input.payoutType === "mobile_wallet"
            ? "M-Pesa Send Money destination enabled for this supplier."
            : input.payoutType === "till"
              ? "Till Send Money destination enabled for this supplier."
              : input.payoutType === "paybill"
                ? "Paybill Send Money destination enabled for this supplier."
                : "Automated Send Money turned off for this supplier.";
        toast.success(label);
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not save payment settings.",
        );
        throw e;
      }
    },
    [selectedId, refreshList],
  );

  const refreshItemLinks = useCallback(async () => {
    if (!selectedId || !canReadCatalog) {
      return;
    }
    try {
      setItemLinks(
        await fetchSupplierItemLinks(selectedId, { branchId: stockBranchId }),
      );
    } catch {
      /* keep existing list */
    }
  }, [selectedId, canReadCatalog, stockBranchId]);

  const prevStockBranchRef = useRef(stockBranchId);
  useEffect(() => {
    const prev = prevStockBranchRef.current;
    prevStockBranchRef.current = stockBranchId;
    if (prev === stockBranchId || !selectedId || !canReadCatalog) {
      return;
    }
    void refreshItemLinks();
  }, [stockBranchId, selectedId, canReadCatalog, refreshItemLinks]);

  const onLinkCatalogItems = async (
    itemIds: string[],
    opts: {
      supplierSku?: string;
      defaultCostPrice?: number;
      setPrimaryForFirst?: boolean;
    },
  ) => {
    if (!selectedId || itemIds.length === 0) {
      throw new Error("Nothing to link.");
    }
    if (!canLinkProducts) {
      throw new Error("Not allowed.");
    }
    setLinksBusy(true);
    setFeedback(null);
    try {
      let primaryLeft = opts.setPrimaryForFirst === true;
      for (const itemId of itemIds) {
        await addItemSupplierLink(itemId, {
          supplierId: selectedId,
          supplierSku: opts.supplierSku,
          defaultCostPrice: opts.defaultCostPrice,
          setPrimary: primaryLeft ? true : undefined,
        });
        primaryLeft = false;
      }
      await refreshItemLinks();
      setFeedback({
        text:
          itemIds.length === 1
            ? "Product linked to this supplier."
            : `Linked ${itemIds.length} products.`,
        kind: "success",
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Link failed.";
      setFeedback({ text: msg, kind: "error" });
      throw error instanceof Error ? error : new Error(msg);
    } finally {
      setLinksBusy(false);
    }
  };

  /** Bulk-move items out of the "Suppliers Not Linked" bucket to a chosen real supplier. */
  const onMoveUnassignedItems = async (
    itemIds: string[],
    targetSupplierId: string,
  ) => {
    if (itemIds.length === 0) {
      throw new Error("Nothing to move.");
    }
    if (!targetSupplierId.trim()) {
      throw new Error("Choose a supplier first.");
    }
    if (!canLinkProducts) {
      throw new Error("Not allowed.");
    }
    setLinksBusy(true);
    setFeedback(null);
    try {
      for (const itemId of itemIds) {
        const link = itemLinks.find((l) => l.itemId === itemId);
        const costRaw = link?.defaultCostPrice;
        const defaultCostPrice =
          costRaw == null || String(costRaw).trim() === ""
            ? undefined
            : Number(costRaw);
        await addItemSupplierLink(itemId, {
          supplierId: targetSupplierId.trim(),
          supplierSku: link?.supplierSku?.trim() || undefined,
          defaultCostPrice:
            defaultCostPrice != null && Number.isFinite(defaultCostPrice)
              ? defaultCostPrice
              : undefined,
          setPrimary: true,
        });
      }
      await refreshItemLinks();
      setFeedback({
        text:
          itemIds.length === 1
            ? "Item moved to the selected supplier."
            : `Moved ${itemIds.length} items to the selected supplier.`,
        kind: "success",
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Move failed.";
      setFeedback({ text: msg, kind: "error" });
      throw error instanceof Error ? error : new Error(msg);
    } finally {
      setLinksBusy(false);
    }
  };

  const onRemoveLink = async (row: SupplierItemLinkRecord) => {
    if (!canLinkProducts) {
      return;
    }
    setLinksBusy(true);
    setFeedback(null);
    try {
      await deleteItemSupplierLink(row.itemId, row.id);
      await refreshItemLinks();
      setFeedback({ text: "Link removed.", kind: "success" });
    } catch (error) {
      setFeedback({
        text: error instanceof Error ? error.message : "Remove link failed.",
        kind: "error",
      });
    } finally {
      setLinksBusy(false);
    }
  };

  const onSetPrimaryLink = async (row: SupplierItemLinkRecord) => {
    if (!canLinkProducts || !row.active) {
      return;
    }
    setLinksBusy(true);
    setFeedback(null);
    try {
      await postItemSupplierLinkSetPrimary(row.itemId, row.id);
      await refreshItemLinks();
      setFeedback({
        text: "Primary supplier updated for that product.",
        kind: "success",
      });
    } catch (error) {
      setFeedback({
        text: error instanceof Error ? error.message : "Could not set primary.",
        kind: "error",
      });
    } finally {
      setLinksBusy(false);
    }
  };

  const onSaveContact = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) {
      return;
    }
    setFeedback(null);
    const payload = {
      name: contactDraft.name?.trim() || "",
      roleLabel: contactDraft.roleLabel?.trim() || "",
      email: contactDraft.email?.trim() || "",
      phone: contactDraft.phone?.trim() || "",
    };
    try {
      if (editingContactId) {
        await patchSupplierContact(selectedId, editingContactId, payload);
        setFeedback({ text: "Contact updated.", kind: "success" });
      } else {
        await createSupplierContact(selectedId, {
          name: payload.name || undefined,
          roleLabel: payload.roleLabel || undefined,
          email: payload.email || undefined,
          phone: payload.phone || undefined,
        });
        setFeedback({ text: "Contact added.", kind: "success" });
      }
      setContacts(await fetchSupplierContacts(selectedId));
      onContactDrawerOpenChange(false);
    } catch (error) {
      setFeedback({
        text:
          error instanceof Error
            ? error.message
            : editingContactId
              ? "Update contact failed."
              : "Add contact failed.",
        kind: "error",
      });
    }
  };

  if (loading) {
    return <DashboardLoading label="Loading session…" />;
  }

  if (!canRead) {
    return (
      <DashboardAccessDenied
        title="Suppliers"
        description={
          <>
            You need{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">
              {Permission.SuppliersRead}
            </code>{" "}
            to view suppliers.
          </>
        }
        backHref={APP_ROUTES.business}
        backLabel="Business settings"
      />
    );
  }

  const directoryFilters = [
    { id: "all", label: "All", count: statusCounts?.all ?? null },
    { id: "owed", label: "Owed", count: owedById ? owedById.size : null },
    { id: "inactive", label: "Inactive", count: statusCounts?.inactive ?? null },
    { id: "blocked", label: "Blocked", count: statusCounts?.blocked ?? null },
  ] as const;

  return (
    <SupplierPageLayout>
      <div
        className={cn(
          "relative flex min-h-0 w-full min-w-0 flex-col gap-1.5 pb-4",
          isLg && "h-full min-h-0 flex-1 overflow-hidden pb-0",
        )}
      >
        <SupplierPageHeader
          canWrite={canWrite}
          canOpenNewSupply={canOpenNewSupply}
          listLoadingInitial={listLoadingInitial}
          totalCount={statusCounts?.all ?? listTotalElements}
          onNewSupplier={() => {
            skipCreateDrawerResetAfterCreate.current = false;
            setCreateDrawerOpen(true);
          }}
          onNewSupply={() => setNewSupplyOpen(true)}
        />

        {feedback ? (
          <DashboardFeedback
            kind={feedback.kind === "error" ? "error" : "success"}
            text={feedback.text}
          />
        ) : null}

        <div
          className={cn(
            supWorkspaceShell,
            "rounded-none border-0 lg:h-auto",
            isLg ? "min-h-0 flex-1" : undefined,
          )}
        >
          <div
            className={cn(
              "grid min-h-0",
              isLg
                ? "min-h-0 flex-1 grid-cols-[minmax(20rem,min(36rem,48%))_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] items-stretch overflow-hidden"
                : "gap-0",
            )}
          >
            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-col",
                isLg
                  ? cn("overflow-hidden border-r", HAIRLINE, ROSTER)
                  : "max-h-[min(70dvh,32rem)] sm:max-h-[calc(100dvh-12rem)]",
              )}
            >
              <div
                className={cn(
                  "flex shrink-0 flex-col gap-1.5 border-b px-3 py-1.5",
                  HAIRLINE,
                  "bg-transparent",
                )}
              >
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <input
                    id="supplier-directory-search"
                    className={cn(
                      dashboardInputClass(listLoadingInitial),
                      "h-8 rounded-xl border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white pl-9 text-sm focus-visible:border-[var(--pos-primary,#0f766e)] focus-visible:ring-0",
                    )}
                    placeholder="Search by name, phone or category"
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    aria-label="Search suppliers"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <div
                    className="flex min-w-0 flex-1 flex-wrap gap-0.5"
                    role="group"
                    aria-label="Filter by status"
                  >
                    {directoryFilters.map((opt) => {
                      const active =
                        opt.id === "owed"
                          ? rosterLens === "owed"
                          : rosterLens === "" &&
                            statusFilter === (opt.id === "all" ? "" : opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={listLoadingInitial}
                          onClick={() => {
                            if (opt.id === "owed") {
                              setRosterLens("owed");
                              setStatusFilter("");
                              return;
                            }
                            setRosterLens("");
                            setStatusFilter(opt.id === "all" ? "" : opt.id);
                          }}
                          className={cn(
                            active ? supChipActive : supChipIdle,
                            "h-7 gap-1 px-2 text-[11px]",
                          )}
                        >
                          {opt.label}
                          {opt.count != null ? (
                            <span className="tabular-nums">{opt.count}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "shrink-0 rounded-xl text-muted-foreground hover:text-foreground",
                      isLg ? "size-8" : "h-8 gap-1 px-2.5 text-xs",
                    )}
                    disabled={listLoadingInitial}
                    onClick={() => void refreshFullDirectory()}
                    aria-label={
                      listLoadingInitial
                        ? "Loading suppliers"
                        : "Refresh supplier list"
                    }
                  >
                    <RefreshCw
                      className={cn(
                        "size-3.5",
                        listLoadingInitial && "animate-spin",
                      )}
                      aria-hidden
                    />
                    {!isLg ? (
                      <span>{listLoadingInitial ? "…" : "Refresh"}</span>
                    ) : null}
                  </Button>
                </div>
              </div>

              <VirtualizedSupplierList
                compact={isLg}
                rows={directoryRows}
                owedById={owedById}
                selectedId={selectedId}
                totalLoaded={rows.length}
                totalElements={listTotalElements}
                onRowClick={(id) => void onSelectSupplier(id)}
                currency={currency}
                canWrite={canWrite}
                deletingId={deletingSupplierId}
                onEdit={(id) => void onEditSupplierFromList(id)}
                onDelete={(row) => void onDeleteSupplierFromList(row)}
                loadingInitial={listLoadingInitial}
                loadingMore={listLoadingMore}
                hasMore={!listLast}
                onLoadMore={loadMoreDirectory}
              />

            </div>

            {isLg ? (
              !detail ? (
                <aside className="flex min-h-0 flex-col overflow-hidden border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white">
                  <SupplierWorkspaceEmpty
                    canWrite={canWrite}
                    canOpenNewSupply={canOpenNewSupply}
                    canReadCatalog={canReadCatalog}
                    totalCount={statusCounts?.all ?? listTotalElements}
                    suggestions={rows}
                    onSelectSupplier={(id) => void onSelectSupplier(id)}
                    onNewSupplier={() => {
                      skipCreateDrawerResetAfterCreate.current = false;
                      setCreateDrawerOpen(true);
                    }}
                    onNewSupply={() => setNewSupplyOpen(true)}
                    currency={currency}
                    totalOwed={
                      owedById
                        ? Array.from(owedById.values()).reduce((sum, value) => sum + value, 0)
                        : null
                    }
                    owedSupplierCount={owedById?.size ?? 0}
                    dueThisWeek={dueThisWeek}
                  />
                </aside>
              ) : (
                <>
                  <aside
                    className={cn(
                      "flex min-h-0 flex-col overflow-hidden border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white",
                    )}
                  >
                    <div className={cn(supPanelHeader)}>
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={supPanelHeaderIcon()}>
                          <Building2 className="size-3" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold leading-tight text-foreground">
                            <SupplierDisplayName
                              name={detail.name}
                              code={detail.code}
                            />
                          </p>
                        </div>
                        {canReadCatalog ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 shrink-0 gap-1 rounded-xl px-2 text-[11px]"
                            onClick={() => setCatalogDrawerOpen(true)}
                          >
                            <Link2 className="size-3" aria-hidden />
                            Catalog
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    {canOrder || canOpenNewSupply ? (
                      <div
                        className={cn(
                          "flex shrink-0 flex-wrap gap-1.5 border-b px-3 py-2",
                          HAIRLINE,
                        )}
                      >
                        {canOrder ? (
                          <Button
                            asChild
                            size="sm"
                            className={cn(supBtnPrimary, "h-8 gap-1 px-2.5 text-[12px]")}
                          >
                            <Link href={newOrderHref(detail.id)}>
                              <ShoppingCart className="size-3.5" aria-hidden />
                              New order
                            </Link>
                          </Button>
                        ) : null}
                        {canOpenNewSupply ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 rounded-xl px-2.5 text-[12px] font-medium shadow-none"
                            title="Records what arrived straight into stock — no purchase order needed."
                            onClick={() => setNewSupplyOpen(true)}
                          >
                            <PackagePlus className="size-3.5" aria-hidden />
                            Record supplies directly
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
                      <SupplierEditColumn
                        variant="sidebar"
                        detail={detail}
                        contacts={contacts}
                        canWrite={canWrite}
                        canDeposit={canDeposit}
                        currency={currency}
                        onDeposit={
                          canDeposit ? () => setAdvanceOpen(true) : undefined
                        }
                        onDeleteSupplier={
                          canWrite
                            ? () => void onDeleteSupplierFromList(detail)
                            : undefined
                        }
                        deletingSupplier={deletingSupplierId === detail.id}
                        selectedInvoiceId={
                          selectedInvoice?.supplierInvoiceId ?? null
                        }
                        onSelectInvoice={handleSelectInvoice}
                        purchaseHistoryRefreshKey={purchaseHistoryKey}
                        onSavePayout={
                          canWrite ? onSaveSupplierPayout : undefined
                        }
                        onPayoutPhoneVerified={
                          canWrite
                            ? (verifiedAt) => {
                                setDetail((d) =>
                                  d
                                    ? { ...d, payoutPhoneVerifiedAt: verifiedAt }
                                    : null,
                                );
                              }
                            : undefined
                        }
                        onEditProfile={
                          canWrite
                            ? () => {
                                setProfileEditDrawerOpen(true);
                              }
                            : undefined
                        }
                        onAddContact={
                          canWrite ? openAddContactDrawer : undefined
                        }
                        onEditContact={
                          canWrite ? openEditContactDrawer : undefined
                        }
                        onDeleteContact={canWrite ? onDeleteContact : undefined}
                        deletingContactId={deletingContactId}
                      />
                    </div>
                  </aside>
                </>
              )
            ) : null}
          </div>
        </div>

        {!isLg && detail ? (
          <SupMobileSelectionBar
            sticky
            name={<SupplierDisplayName name={detail.name} code={detail.code} />}
          >
            {canOrder ? (
              <Button
                asChild
                size="sm"
                className="h-11 min-h-11 shrink-0 gap-1.5 rounded-xl"
              >
                <Link href={newOrderHref(detail.id)}>
                  <ShoppingCart className="size-4" aria-hidden />
                  New order
                </Link>
              </Button>
            ) : null}
            {canOpenNewSupply ? (
              <Button
                type="button"
                variant={canOrder ? "outline" : "default"}
                size="sm"
                className="h-11 min-h-11 shrink-0 gap-1.5 rounded-xl"
                title="Records what arrived straight into stock — no purchase order needed."
                onClick={() => setNewSupplyOpen(true)}
              >
                <PackagePlus className="size-4" aria-hidden />
                Record supplies directly
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 min-h-11 shrink-0 gap-1.5 rounded-xl"
              onClick={() => setEditDrawerOpen(true)}
            >
              <Building2 className="size-4" aria-hidden />
              Details & bills
            </Button>
            {canReadCatalog ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 shrink-0 gap-1.5 rounded-xl"
                onClick={() => setCatalogDrawerOpen(true)}
              >
                <Link2 className="size-4" aria-hidden />
                Products
              </Button>
            ) : null}
            {canDeposit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 shrink-0 gap-1.5 rounded-xl"
                onClick={() => setAdvanceOpen(true)}
              >
                <Wallet className="size-4" aria-hidden />
                Pay in advance
              </Button>
            ) : null}
          </SupMobileSelectionBar>
        ) : null}

        {!isLg && !detail ? (
          <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.05]">
            <SupplierWorkspaceEmpty
              compact
              canWrite={canWrite}
              canOpenNewSupply={canOpenNewSupply}
              canReadCatalog={canReadCatalog}
              totalCount={statusCounts?.all ?? listTotalElements}
              suggestions={rows}
              onSelectSupplier={(id) => void onSelectSupplier(id)}
              onNewSupplier={() => {
                skipCreateDrawerResetAfterCreate.current = false;
                setCreateDrawerOpen(true);
              }}
              onNewSupply={() => setNewSupplyOpen(true)}
              currency={currency}
              totalOwed={
                owedById
                  ? Array.from(owedById.values()).reduce((sum, value) => sum + value, 0)
                  : null
              }
              owedSupplierCount={owedById?.size ?? 0}
              dueThisWeek={dueThisWeek}
            />
          </div>
        ) : null}

        <>
            <FormDrawer
              open={editDrawerOpen}
              onOpenChange={setEditDrawerOpen}
              title="Supplier details"
              description="Overview, commercial data, and contacts. Use the buttons below to edit the profile or manage contacts."
              contextLabel="Supplier record"
              icon={<PencilLine className="size-5 text-primary" aria-hidden />}
              width="wide"
              footer={
                <SupDrawerFooter
                  onCancel={() => setEditDrawerOpen(false)}
                  cancelLabel="Close"
                >
                  {/* Delete is a small icon in the drawer's action row (with a
                      confirm), not a big button beside Close. */}
                  {detail && canOpenNewSupply ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-full gap-1.5 rounded-xl px-4 font-medium sm:h-9 sm:w-auto"
                      title="Records what arrived straight into stock — no purchase order needed."
                      onClick={() => {
                        setEditDrawerOpen(false);
                        setNewSupplyOpen(true);
                      }}
                    >
                      <PackagePlus className="size-4" aria-hidden />
                      Record supplies directly
                    </Button>
                  ) : null}
                  {detail && canOrder ? (
                    <Button
                      asChild
                      className={cn(supBtnPrimary, "h-12 w-full gap-1.5 px-4 sm:h-9 sm:w-auto")}
                    >
                      <Link href={newOrderHref(detail.id)}>
                        <ShoppingCart className="size-4" aria-hidden />
                        New order
                      </Link>
                    </Button>
                  ) : null}
                </SupDrawerFooter>
              }
            >
              <SupplierEditColumn
                detail={detail}
                contacts={contacts}
                canWrite={canWrite}
                canDeposit={canDeposit}
                currency={currency}
                onDeposit={
                  canDeposit
                    ? () => {
                        setEditDrawerOpen(false);
                        setAdvanceOpen(true);
                      }
                    : undefined
                }
                selectedInvoiceId={selectedInvoice?.supplierInvoiceId ?? null}
                onSelectInvoice={handleSelectInvoice}
                purchaseHistoryRefreshKey={purchaseHistoryKey}
                onSavePayout={canWrite ? onSaveSupplierPayout : undefined}
                onPayoutPhoneVerified={
                  canWrite
                    ? (verifiedAt) => {
                        setDetail((d) =>
                          d ? { ...d, payoutPhoneVerifiedAt: verifiedAt } : null,
                        );
                      }
                    : undefined
                }
                onEditProfile={
                  canWrite
                    ? () => {
                        setEditDrawerOpen(false);
                        setProfileEditDrawerOpen(true);
                      }
                    : undefined
                }
                onAddContact={
                  canWrite
                    ? () => {
                        setEditDrawerOpen(false);
                        openAddContactDrawer();
                      }
                    : undefined
                }
                onEditContact={
                  canWrite
                    ? (contact) => {
                        setEditDrawerOpen(false);
                        openEditContactDrawer(contact);
                      }
                    : undefined
                }
                onDeleteContact={canWrite ? onDeleteContact : undefined}
                deletingContactId={deletingContactId}
                onDeleteSupplier={
                  canWrite && detail
                    ? () => {
                        setEditDrawerOpen(false);
                        void onDeleteSupplierFromList(detail);
                      }
                    : undefined
                }
                deletingSupplier={
                  detail ? deletingSupplierId === detail.id : false
                }
              />
            </FormDrawer>

            <FormDrawer
              open={catalogDrawerOpen}
              onOpenChange={setCatalogDrawerOpen}
              title="Catalog & links"
              description="Browse the full catalog with filters and multi-select to attach items."
              contextLabel="Catalog"
              icon={<Link2 className="size-5 text-primary" aria-hidden />}
              width="wide"
              footer={
                <SupDrawerFooter
                  onCancel={() => setCatalogDrawerOpen(false)}
                  cancelLabel="Close"
                />
              }
            >
              <SupplierCatalogColumn
                detail={detail}
                canReadCatalog={canReadCatalog}
                canLinkProducts={canLinkProducts}
                itemLinks={itemLinks}
                linksBusy={linksBusy}
                onRemoveLink={onRemoveLink}
                onSetPrimaryLink={onSetPrimaryLink}
                onLinkCatalogItems={onLinkCatalogItems}
                onMoveUnassignedItems={onMoveUnassignedItems}
                onRefreshLinks={refreshItemLinks}
              />
            </FormDrawer>

            <FormDrawer
              open={invoiceDrawerOpen}
              onOpenChange={(open) => {
                setInvoiceDrawerOpen(open);
                if (!open) {
                  setSelectedInvoice(null);
                }
              }}
              title={selectedInvoice?.invoiceNumber ?? "Supply bill"}
              contextLabel="Purchase"
              icon={<Receipt className="size-5 text-primary" aria-hidden />}
              width="wide"
              footer={
                <SupDrawerFooter
                  onCancel={() => {
                    setInvoiceDrawerOpen(false);
                    setSelectedInvoice(null);
                  }}
                  cancelLabel="Close"
                />
              }
            >
              <SupplierSupplyInvoicePanel
                invoiceId={selectedInvoice?.supplierInvoiceId ?? null}
                onUpdated={() => setPurchaseHistoryKey((k) => k + 1)}
              />
            </FormDrawer>
          </>

        {canWrite && detail ? (
          <>
            <FormDrawer
              open={profileEditDrawerOpen}
              onOpenChange={setProfileEditDrawerOpen}
              title="Edit profile"
              description="Identity, notes, commercial data, and payment instructions."
              contextLabel="Workspace"
              icon={<PencilLine className="size-5 text-primary" aria-hidden />}
              width="wide"
              footer={
                <SupDrawerFooter
                  onCancel={() => setProfileEditDrawerOpen(false)}
                  submitLabel="Save changes"
                  submitForm="supplier-patch-form"
                />
              }
            >
              <form
                id="supplier-patch-form"
                className="space-y-8"
                onSubmit={onPatchSave}
              >
                <FormDrawerFields
                  legend="Supplier profile"
                  hint="All changes save to this supplier record and sync to the directory list."
                >
                  <SupplierProfileFields
                    draft={patchDraft}
                    onDraftChange={(partial) =>
                      setPatchDraft((p) => ({ ...p, ...partial }))
                    }
                  />
                </FormDrawerFields>
              </form>
            </FormDrawer>

            <FormDrawer
              open={contactDrawerOpen}
              onOpenChange={onContactDrawerOpenChange}
              title={editingContactId ? "Edit contact" : "Add contact"}
              description="Fill the card — phone or email is enough to reach them later."
              contextLabel="Workspace"
              icon={
                editingContactId ? (
                  <UserRoundPen className="size-5 text-primary" aria-hidden />
                ) : (
                  <UserPlus className="size-5 text-primary" aria-hidden />
                )
              }
              width="wide"
              footer={
                <SupDrawerFooter
                  onCancel={() => onContactDrawerOpenChange(false)}
                  submitLabel={
                    editingContactId ? "Save contact" : "Add contact"
                  }
                  submitForm="supplier-contact-form"
                />
              }
            >
              <form
                id="supplier-contact-form"
                className="space-y-5"
                onSubmit={onSaveContact}
              >
                <FormDrawerFields
                  legend="Business card"
                  hint="Stored on this supplier only."
                >
                  <SupplierContactForm
                    draft={contactDraft}
                    onChange={(partial) =>
                      setContactDraft((d) => ({ ...d, ...partial }))
                    }
                  />
                </FormDrawerFields>
              </form>
            </FormDrawer>
          </>
        ) : null}

        {canWrite ? (
          <FormDrawer
            open={createDrawerOpen}
            onboardingTarget={ONBOARDING_TARGETS.supplierDrawer}
            onOpenChange={onCreateDrawerOpenChange}
            title={
              attachReport
                ? attachReport.topUp
                  ? "Supplier updated"
                  : "Supplier added"
                : attachCandidate
                  ? "Add supplier"
                  : "New supplier"
            }
            description={
              attachReport
                ? "Here is what happened to each of their products."
                : attachCandidate
                  ? "Choose which of their products to bring into your shop."
                  : "Name first. Add how you pay them so Supplies → Pay is one tap later."
            }
            contextLabel="Purchasing"
            icon={<Truck className="size-5 text-primary" aria-hidden />}
            width="wide"
            bodyLayout={attachCandidate ? "fill" : "scroll"}
            footer={
              attachCandidate ? undefined : (
                <SupDrawerFooter
                  onCancel={() => onCreateDrawerOpenChange(false)}
                  submitLabel={
                    createIdentityConflict
                      ? "Already in your directory"
                      : canViewMarketplace
                        ? "Create global supplier"
                        : "Create supplier"
                  }
                  submitForm="new-supplier-form"
                  submitDisabled={Boolean(createIdentityConflict)}
                />
              )
            }
          >
            {/* Kept mounted (just hidden) while the product step shows, so Back returns to the same suggestions. */}
            <div hidden={Boolean(attachCandidate)}>
              <form
                id="new-supplier-form"
                className="space-y-8"
                onSubmit={onCreate}
              >
                <NewSupplierForm
                  draft={createDraft}
                  onDraftChange={(partial) =>
                    setCreateDraft((d) => ({ ...d, ...partial }))
                  }
                  lookupSupplierNumber={lookupSupplierNumber}
                  onLookupSupplierNumberChange={setLookupSupplierNumber}
                  canViewMarketplace={canViewMarketplace}
                  canConnectMarketplace={canConnectMarketplace}
                  onIdentityConflictChange={setCreateIdentityConflict}
                  onBrowseMarketplace={() => {
                    setCreateDrawerOpen(false);
                    router.push(APP_ROUTES.findSuppliers);
                  }}
                  onChooseSupplier={setAttachCandidate}
                  onOpenSupplier={openSupplierFromDrawer}
                />
              </form>
            </div>
            {attachReport ? (
              <SupplierAttachReport
                result={attachReport.result}
                requested={attachReport.requested}
                topUp={attachReport.topUp}
                onDone={closeAttachReport}
              />
            ) : attachCandidate ? (
              <SupplierAttachStep
                key={
                  attachCandidate.marketplaceSupplierId ??
                  attachCandidate.localSupplierId ??
                  "candidate"
                }
                candidate={attachCandidate}
                onBack={() => setAttachCandidate(null)}
                onAttached={onAttachedFromDrawer}
                onOpenSupplier={openSupplierFromDrawer}
              />
            ) : null}
          </FormDrawer>
        ) : null}

        {canOpenNewSupply ? (
          <NewSupplyDrawer
            open={newSupplyOpen}
            onOpenChange={setNewSupplyOpen}
            onPosted={() => {
              if (selectedId) {
                void refreshItemLinks();
              }
            }}
            initialSupplier={detail}
          />
        ) : null}

        {canDeposit ? (
          <AdvanceDepositDrawer
            open={advanceOpen}
            onOpenChange={setAdvanceOpen}
            onDeposited={() => {
              if (selectedId) {
                void onSelectSupplier(selectedId);
              }
              setPurchaseHistoryKey((k) => k + 1);
            }}
            currency={currency}
            initialSupplierId={detail?.id ?? selectedId}
          />
        ) : null}
      </div>
    </SupplierPageLayout>
  );
}
