"use client";

import { useSessionBranch } from "@/hooks/use-session-scope";
import { useTeamAccountSync } from "@/hooks/use-team-account-sync";
import { isServiceBusiness } from "@/lib/business-store-type";
import { rolesForBusiness } from "@/lib/role-formats";
import { IS_DESKTOP } from "@/lib/runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";

import {
  DashboardFeedback,
  DashboardLoadError,
  DashboardLoading,
  dashboardInputClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { FormDrawer, FormDrawerMessageBanner } from "@/components/form-drawer";
import { StaffProfileDrawer } from "@/components/staff/staff-profile-drawer";
import { Button } from "@/components/ui/button";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import { APP_ROUTES } from "@/lib/config";
import { cn } from "@/lib/utils";
import {
  assignUserRole,
  createStaffSalary,
  createUser,
  deactivateUser,
  deleteUser,
  reactivateUser,
  fetchBranches,
  fetchRoles,
  fetchStaffProfile,
  fetchStaffProfiles,
  fetchUserPin,
  fetchUsers,
  forceLogoutUser,
  setUserItemTypes,
  setUserPassword,
  setUserPin,
  updateStaffProfile,
  updateUser,
  type JoinPayMode,
  type BranchRecord,
  type RoleRecord,
  type UserRecord,
} from "@/lib/api";
import { JOIN_PAY_MODES } from "@/lib/payroll-utils";
import { hasPermission, Permission } from "@/lib/permissions";

import { UsersTheatre } from "./_components/users-theatre";
import { AssignDepartmentsModal } from "./_components/assign-departments-modal";
import { UserPayFields } from "./_components/user-pay-fields";
import { nairobiToday, setCommissionPlan } from "@/lib/service-business-api";
import { buildPayPlan, DEFAULT_PAY_PLAN, type PayPlan, type PayPlanDraft } from "@/lib/user-pay-plan";
import { accountEmailLabel } from "@/lib/team-accounts";
import {
  buildCreateUserPayload,
  DEFAULT_USER_DRAFT,
  MIN_PASSWORD_LENGTH,
  type CredentialMethod,
  type UserDraft,
} from "./_lib/create-user-draft";
import { isDepartmentHeadRole } from "@/lib/department-counter";
import { RolePicker } from "./_components/role-picker";
import { StaffPhoneRequestsPanel } from "./_components/staff-phone-requests-panel";
import { ReferenceRequestsPanel } from "./_components/reference-requests-panel";

type Feedback = { kind: "success" | "error"; text: string } | null;

export default function UsersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { me, refreshSession, itemTypes, business } = useDashboard();
  const { branchName } = useSessionBranch();
  const [users, setUsers] = useState<UserRecord[]>([]);
  // Every role the server knows. What the screen offers is `roles`, below, narrowed to the
  // formats this shop runs: a chemist is not offered Kitchen staff or Butcher Cashier.
  const [allRoles, setRoles] = useState<RoleRecord[]>([]);
  const heldRoleIds = useMemo(
    () => users.flatMap((user) => (user.role?.id ? [user.role.id] : [])),
    [users],
  );
  // People already on the team keep their role in the list, so it can be changed.
  // Adding someone only offers jobs this shop actually runs.
  const roles = useMemo(
    () => rolesForBusiness(allRoles, business, heldRoleIds),
    [allRoles, business, heldRoleIds],
  );
  const rolesToOffer = useMemo(
    () => rolesForBusiness(allRoles, business),
    [allRoles, business],
  );
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [filterStatus, setFilterStatus] = useState("");
  const [filterRoleId, setFilterRoleId] = useState("");
  const [filterBranchId, setFilterBranchId] = useState("");
  const [draft, setDraft] = useState<UserDraft>(DEFAULT_USER_DRAFT);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [editingName, setEditingName] = useState<Record<string, string>>({});
  const [roleChange, setRoleChange] = useState<Record<string, string>>({});
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [inviteDrawerOpen, setInviteDrawerOpen] = useState(false);
  const skipInviteDrawerResetAfterCreate = useRef(false);
  const [savingNameId, setSavingNameId] = useState<string | null>(null);
  const [savingRoleId, setSavingRoleId] = useState<string | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [signingOutId, setSigningOutId] = useState<string | null>(null);
  const [branchChange, setBranchChange] = useState<Record<string, string>>({});
  const [savingBranchId, setSavingBranchId] = useState<string | null>(null);
  const [deptChange, setDeptChange] = useState<Record<string, string[]>>({});
  const [savingDeptId, setSavingDeptId] = useState<string | null>(null);
  const [deptAssignUserId, setDeptAssignUserId] = useState<string | null>(null);
  const [deptAssignDraft, setDeptAssignDraft] = useState<string[]>([]);
  const [deptAssignSaving, setDeptAssignSaving] = useState(false);
  const [passwordEditUserId, setPasswordEditUserId] = useState<string | null>(
    null,
  );
  const [passwordDraft, setPasswordDraft] = useState<
    Record<string, { password: string; confirm: string }>
  >({});
  const [savingPasswordId, setSavingPasswordId] = useState<string | null>(null);
  const [pinEditUserId, setPinEditUserId] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState<
    Record<string, { pin: string; confirm: string }>
  >({});
  const [savingPinId, setSavingPinId] = useState<string | null>(null);
  const [pinViewUserId, setPinViewUserId] = useState<string | null>(null);
  const [pinViewValue, setPinViewValue] = useState<
    Record<
      string,
      { loading: boolean; pin: string | null; message: string | null }
    >
  >({});
  const [pinRevealed, setPinRevealed] = useState<Record<string, boolean>>({});
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [profileUserLabel, setProfileUserLabel] = useState("");
  const [payrollInclude, setPayrollInclude] = useState<Record<string, boolean>>(
    {},
  );
  const [payrollSavingId, setPayrollSavingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const isOwner = me?.role?.key === "owner";
  const canCreate = hasPermission(me?.permissions, Permission.UsersCreate);
  const canUpdate = hasPermission(me?.permissions, Permission.UsersUpdate);
  const canReadStaffProfile = hasPermission(
    me?.permissions,
    Permission.StaffProfileRead,
  );
  const canTogglePayroll = hasPermission(
    me?.permissions,
    Permission.StaffHrUpdate,
  );
  const canAssign = hasPermission(me?.permissions, Permission.UsersAssignRole);
  const canDeactivate = hasPermission(
    me?.permissions,
    Permission.UsersDeactivate,
  );

  const loadData = useCallback(() => {
    const filters = {
      status: filterStatus.trim() || undefined,
      roleId: filterRoleId.trim() || undefined,
      branchId: filterBranchId.trim() || undefined,
    };
    return Promise.all([fetchUsers(filters), fetchRoles(), fetchBranches()])
      .then(([userRows, roleRows, branchRows]) => {
        setUsers(userRows);
        setRoles(roleRows);
        setBranches(branchRows);
        setLoadFailed(false);
        setFeedback(null);
      })
      .catch((error) => {
        setLoadFailed(true);
        setFeedback({
          kind: "error",
          text:
            error instanceof Error ? error.message : "Failed to load users.",
        });
      })
      .finally(() => {
        setFirstLoadDone(true);
      });
  }, [filterStatus, filterRoleId, filterBranchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // A service shop's team members added by name get their account here, so the list is everyone.
  useTeamAccountSync(isServiceBusiness(business) && !IS_DESKTOP, () => void loadData());

  const loadPayrollFlags = useCallback(async () => {
    if (!canTogglePayroll) {
      setPayrollInclude({});
      return;
    }
    try {
      const profiles = await fetchStaffProfiles();
      const next: Record<string, boolean> = {};
      for (const profile of profiles) {
        // Staff with no login have no user row in this directory.
        if (!profile.userId) continue;
        next[profile.userId] = profile.publicFields.includeInPayroll !== false;
      }
      setPayrollInclude(next);
    } catch {
      // Payroll toggles stay best-effort; directory still works without them.
    }
  }, [canTogglePayroll]);

  useEffect(() => {
    if (!firstLoadDone) return;
    void loadPayrollFlags();
  }, [firstLoadDone, loadPayrollFlags, users.length, profileUserId]);

  // Deep link: /users?profile=<userId> opens the staff profile drawer.
  useEffect(() => {
    if (!firstLoadDone || !canReadStaffProfile) return;
    const profileId = searchParams.get("profile")?.trim();
    if (!profileId) return;
    const match = users.find((u) => u.id === profileId);
    setProfileUserId(profileId);
    setProfileUserLabel(match ? `${match.name} · ${accountEmailLabel(match.email)}` : profileId);
  }, [firstLoadDone, canReadStaffProfile, searchParams, users]);

  // For non-owner users, restrict branch filter to their assigned branch
  useEffect(() => {
    if (!isOwner && me?.branchId) {
      setFilterBranchId(me.branchId);
    }
  }, [isOwner, me?.branchId]);

  const activeFilterCount =
    (filterStatus ? 1 : 0) +
    (filterRoleId ? 1 : 0) +
    (isOwner && filterBranchId ? 1 : 0);

  const branchById = useMemo(() => {
    const map = new Map<string, BranchRecord>();
    for (const b of branches) map.set(b.id, b);
    return map;
  }, [branches]);

  const resetInviteDraft = useCallback(() => {
    setDraft({
      ...DEFAULT_USER_DRAFT,
      // No role to start with: the first one in a list used to be Owner.
      roleId: "",
      branchId: isOwner ? "" : (me?.branchId ?? ""),
    });
  }, [roles, isOwner, me?.branchId]);

  const onInviteDrawerOpenChange = (open: boolean) => {
    if (open) setFeedback(null);
    if (!open) {
      if (skipInviteDrawerResetAfterCreate.current) {
        skipInviteDrawerResetAfterCreate.current = false;
      } else {
        resetInviteDraft();
      }
    }
    setInviteDrawerOpen(open);
  };

  // A link from elsewhere ("Add someone to your team") opens the form straight away.
  const askedToAdd = searchParams.get("add") === "1";
  useEffect(() => {
    if (askedToAdd) setInviteDrawerOpen(true);
  }, [askedToAdd]);

  const openDepartmentAssign = (user: UserRecord) => {
    setDeptAssignUserId(user.id);
    setDeptAssignDraft(user.itemTypeIds ?? []);
  };

  // A shop that sells services asks how the new person is paid: salary, commission, or both.
  const serviceShop = isServiceBusiness(business) && !IS_DESKTOP;
  const canSetSalary = hasPermission(me?.permissions, Permission.PayrollManage);
  const canSetCommission = hasPermission(me?.permissions, Permission.CommissionsPlansManage);
  const [pay, setPay] = useState<PayPlanDraft>(DEFAULT_PAY_PLAN);

  /**
   * Records how the new person is paid, after their account exists. Returns what could not be
   * saved, in words for the owner: the person is already created, so a failure here is something
   * to finish on Payroll or Commissions, not a reason to lose the account.
   */
  const applyPayPlan = async (userId: string, plan: PayPlan): Promise<string[]> => {
    const unfinished: string[] = [];
    if (plan.commission) {
      try {
        const profile = await fetchStaffProfile(userId);
        if (!profile.id) throw new Error("no profile");
        await setCommissionPlan(profile.id, plan.commission);
        // On commission means they serve customers: let them be chosen at the till and booked.
        await updateStaffProfile(userId, { bookable: true });
      } catch {
        unfinished.push("their commission (set it on the Commissions page)");
      }
    }
    if (plan.salary != null) {
      try {
        await createStaffSalary(userId, { amount: plan.salary, effectiveFrom: nairobiToday() });
      } catch {
        unfinished.push("their salary (set it on Payroll)");
      }
    }
    return unfinished;
  };

  const onCreateUser = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.roleId || !roles.some((role) => role.id === draft.roleId)) {
      setFeedback({ kind: "error", text: "Choose what this person will do." });
      return;
    }
    const built = buildCreateUserPayload(draft);
    if (!built.ok) {
      setFeedback({ kind: "error", text: built.error });
      return;
    }
    let plan: PayPlan | null = null;
    if (serviceShop) {
      // Only what this person is allowed to set is read; the rest is left for whoever may.
      const checked = buildPayPlan({
        ...pay,
        salary: canSetSalary ? pay.salary : "",
        mode: canSetCommission ? pay.mode : "salary",
      });
      if (!checked.ok) {
        setFeedback({ kind: "error", text: checked.error });
        return;
      }
      plan = checked.plan;
    }
    const createdEmail = draft.email.trim().toLowerCase();
    const createdRoleId = draft.roleId;
    const createdRole = roles.find((r) => r.id === createdRoleId);
    setCreating(true);
    setFeedback(null);
    try {
      await createUser(built.payload);
      setDraft((previous) => ({ ...DEFAULT_USER_DRAFT, roleId: previous.roleId }));
      const nextUsers = await fetchUsers();
      setUsers(nextUsers);
      let unfinished: string[] = [];
      if (plan && (plan.commission || plan.salary != null)) {
        const createdUser = nextUsers.find((u) => u.email.trim().toLowerCase() === createdEmail);
        unfinished = createdUser
          ? await applyPayPlan(createdUser.id, plan)
          : ["how they are paid (set it on Payroll or Commissions)"];
      }
      setPay(DEFAULT_PAY_PLAN);
      await refreshSession();
      skipInviteDrawerResetAfterCreate.current = true;
      setInviteDrawerOpen(false);
      setFeedback(
        unfinished.length > 0
          ? { kind: "error", text: `${built.success} But we could not save ${unfinished.join(" or ")}.` }
          : { kind: "success", text: built.success },
      );
      if (isDepartmentHeadRole(createdRole?.key)) {
        const created =
          nextUsers.find((u) => u.email.trim().toLowerCase() === createdEmail) ??
          null;
        if (created) openDepartmentAssign(created);
      }
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Create user failed.",
      });
    } finally {
      setCreating(false);
    }
  };

  const onSaveName = async (userId: string) => {
    const name = editingName[userId]?.trim();
    if (!name) {
      return;
    }
    setSavingNameId(userId);
    setFeedback(null);
    try {
      await updateUser(userId, { name });
      await loadData();
      setEditingName((previous) => {
        const next = { ...previous };
        delete next[userId];
        return next;
      });
      setFeedback({ kind: "success", text: "User updated." });
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Update failed.",
      });
    } finally {
      setSavingNameId(null);
    }
  };

  const onAssignRole = async (userId: string) => {
    const row = users.find((u) => u.id === userId);
    const selected = roleChange[userId] ?? row?.role?.id ?? "";
    if (!selected || selected === row?.role?.id) {
      setFeedback({
        kind: "error",
        text: "Choose a different role, then save.",
      });
      return;
    }
    const nextRole = roles.find((r) => r.id === selected);
    setSavingRoleId(userId);
    setFeedback(null);
    try {
      await assignUserRole(userId, selected);
      setRoleChange((previous) => {
        const next = { ...previous };
        delete next[userId];
        return next;
      });
      await loadData();
      await refreshSession();
      setFeedback({ kind: "success", text: "Role updated." });
      if (isDepartmentHeadRole(nextRole?.key)) {
        const updated = (await fetchUsers()).find((u) => u.id === userId);
        if (updated) openDepartmentAssign(updated);
      }
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Role update failed.",
      });
    } finally {
      setSavingRoleId(null);
    }
  };

  const onSaveDepartmentAssignModal = async () => {
    if (!deptAssignUserId) return;
    setDeptAssignSaving(true);
    setFeedback(null);
    try {
      await setUserItemTypes(deptAssignUserId, deptAssignDraft);
      setDeptChange((previous) => {
        const next = { ...previous };
        delete next[deptAssignUserId];
        return next;
      });
      await loadData();
      await refreshSession();
      setDeptAssignUserId(null);
      setFeedback({ kind: "success", text: "Departments assigned." });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Failed to update departments.",
      });
    } finally {
      setDeptAssignSaving(false);
    }
  };

  const onDeactivate = (userId: string) => {
    showThemedConfirmToast({
      id: `deactivate-user-${userId}`,
      title: "Deactivate this user?",
      description:
        "They are signed out of every device and lose access. Their plan seat frees up so you can invite someone else.",
      confirmLabel: "Deactivate",
      onConfirm: async () => {
        setDeactivatingId(userId);
        setFeedback(null);
        try {
          await deactivateUser(userId);
          await loadData();
          await refreshSession();
          setFeedback({ kind: "success", text: "User deactivated." });
        } catch (error) {
          setFeedback({
            kind: "error",
            text: error instanceof Error ? error.message : "Deactivate failed.",
          });
        } finally {
          setDeactivatingId(null);
        }
      },
    });
  };

  const onReactivate = (userId: string) => {
    showThemedConfirmToast({
      id: `reactivate-user-${userId}`,
      title: "Reactivate this user?",
      description:
        "They can sign in again. This uses a plan seat.",
      confirmLabel: "Reactivate",
      confirmVariant: "default",
      onConfirm: async () => {
        setReactivatingId(userId);
        setFeedback(null);
        try {
          await reactivateUser(userId);
          await loadData();
          await refreshSession();
          setFeedback({ kind: "success", text: "User reactivated." });
        } catch (error) {
          setFeedback({
            kind: "error",
            text: error instanceof Error ? error.message : "Reactivate failed.",
          });
        } finally {
          setReactivatingId(null);
        }
      },
    });
  };

  const onDelete = (userId: string, email: string) => {
    showThemedConfirmToast({
      id: `delete-user-${userId}`,
      title: "Delete this user permanently?",
      description: `${email} will be removed from the team directory and payroll. Past sales and payslips stay on file. Owner and admin accounts cannot be deleted.`,
      confirmLabel: "Delete",
      onConfirm: async () => {
        setDeletingId(userId);
        setFeedback(null);
        try {
          await deleteUser(userId);
          if (profileUserId === userId) {
            setProfileUserId(null);
            setProfileUserLabel("");
          }
          if (selectedId === userId) {
            setSelectedId(null);
            setMobileShowDetail(false);
          }
          await loadData();
          await refreshSession();
          setFeedback({ kind: "success", text: "User deleted." });
        } catch (error) {
          setFeedback({
            kind: "error",
            text: error instanceof Error ? error.message : "Delete failed.",
          });
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const onTogglePayroll = async (userId: string, include: boolean) => {
    setPayrollSavingId(userId);
    setFeedback(null);
    try {
      const updated = await updateStaffProfile(userId, {
        includeInPayroll: include,
      });
      setPayrollInclude((previous) => ({
        ...previous,
        [userId]: updated.publicFields.includeInPayroll !== false,
      }));
      setFeedback({
        kind: "success",
        text: include
          ? "Added to payroll."
          : "Removed from payroll (still on the team).",
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not update payroll inclusion.",
      });
    } finally {
      setPayrollSavingId(null);
    }
  };

  const onForceLogout = (userId: string, email: string) => {
    showThemedConfirmToast({
      id: `force-logout-user-${userId}`,
      title: "Sign this user out everywhere?",
      description: `${email} will be signed out of every device and till. Their password and PIN keep working, so they can sign back in.`,
      confirmLabel: "Sign out",
      onConfirm: async () => {
        setSigningOutId(userId);
        setFeedback(null);
        try {
          const { revokedSessions } = await forceLogoutUser(userId);
          setFeedback({
            kind: "success",
            text:
              revokedSessions > 0
                ? `Signed out of ${revokedSessions} ${
                    revokedSessions === 1 ? "session" : "sessions"
                  }.`
                : "That user was already signed out everywhere.",
          });
        } catch (error) {
          setFeedback({
            kind: "error",
            text: error instanceof Error ? error.message : "Sign out failed.",
          });
        } finally {
          setSigningOutId(null);
        }
      },
    });
  };

  const clearPasswordEdit = (userId: string) => {
    setPasswordEditUserId((current) => (current === userId ? null : current));
    setPasswordDraft((previous) => {
      const next = { ...previous };
      delete next[userId];
      return next;
    });
  };

  const clearPinEdit = (userId: string) => {
    setPinEditUserId((current) => (current === userId ? null : current));
    setPinDraft((previous) => {
      const next = { ...previous };
      delete next[userId];
      return next;
    });
  };

  const clearPinView = (userId: string) => {
    setPinViewUserId((current) => (current === userId ? null : current));
    setPinViewValue((previous) => {
      const next = { ...previous };
      delete next[userId];
      return next;
    });
    setPinRevealed((previous) => {
      const next = { ...previous };
      delete next[userId];
      return next;
    });
  };

  const beginPasswordEdit = (userId: string) => {
    clearPinEdit(userId);
    clearPinView(userId);
    setPasswordEditUserId(userId);
    setPasswordDraft((previous) => ({
      ...previous,
      [userId]: { password: "", confirm: "" },
    }));
  };

  const beginPinEdit = (userId: string) => {
    clearPasswordEdit(userId);
    clearPinView(userId);
    setPinEditUserId(userId);
    setPinDraft((previous) => ({
      ...previous,
      [userId]: { pin: "", confirm: "" },
    }));
  };

  const onViewPin = async (userId: string) => {
    clearPasswordEdit(userId);
    clearPinEdit(userId);
    setPinViewUserId(userId);
    setPinRevealed((previous) => ({ ...previous, [userId]: true }));
    setPinViewValue((previous) => ({
      ...previous,
      [userId]: { loading: true, pin: null, message: null },
    }));
    setFeedback(null);
    try {
      const result = await fetchUserPin(userId);
      if (!result.hasPin) {
        setPinViewValue((previous) => ({
          ...previous,
          [userId]: {
            loading: false,
            pin: null,
            message: "No PIN set for this user.",
          },
        }));
        return;
      }
      if (!result.recoverable || !result.pin) {
        setPinViewValue((previous) => ({
          ...previous,
          [userId]: {
            loading: false,
            pin: null,
            message:
              "This PIN was set before viewable storage. Set a new PIN to enable viewing.",
          },
        }));
        return;
      }
      setPinViewValue((previous) => ({
        ...previous,
        [userId]: { loading: false, pin: result.pin, message: null },
      }));
    } catch (error) {
      clearPinView(userId);
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Failed to load PIN.",
      });
    }
  };

  const onSavePassword = async (userId: string) => {
    const draft = passwordDraft[userId];
    const password = draft?.password ?? "";
    const confirm = draft?.confirm ?? "";
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFeedback({
        kind: "error",
        text: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }
    if (password !== confirm) {
      setFeedback({ kind: "error", text: "Passwords do not match." });
      return;
    }
    setSavingPasswordId(userId);
    setFeedback(null);
    try {
      await setUserPassword(userId, password);
      clearPasswordEdit(userId);
      await loadData();
      setFeedback({ kind: "success", text: "Password updated." });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : "Password update failed.",
      });
    } finally {
      setSavingPasswordId(null);
    }
  };

  const onSavePin = async (userId: string) => {
    const draft = pinDraft[userId];
    const pin = draft?.pin?.trim() ?? "";
    const confirm = draft?.confirm?.trim() ?? "";
    if (!/^\d{4,6}$/.test(pin)) {
      setFeedback({
        kind: "error",
        text: "PIN must be 4 to 6 digits.",
      });
      return;
    }
    if (pin !== confirm) {
      setFeedback({ kind: "error", text: "PINs do not match." });
      return;
    }
    const target = users.find((row) => row.id === userId);
    if (target && !target.branchId) {
      setFeedback({
        kind: "error",
        text: "Assign a branch before setting a PIN (PIN login is branch-scoped).",
      });
      return;
    }
    setSavingPinId(userId);
    setFeedback(null);
    try {
      await setUserPin(userId, pin);
      clearPinEdit(userId);
      await loadData();
      setFeedback({ kind: "success", text: "PIN updated." });
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "PIN update failed.",
      });
    } finally {
      setSavingPinId(null);
    }
  };

  const onSaveDepartments = async (userId: string) => {
    const selected = deptChange[userId] ?? [];
    setSavingDeptId(userId);
    setFeedback(null);
    try {
      await setUserItemTypes(userId, selected);
      setDeptChange((previous) => {
        const next = { ...previous };
        delete next[userId];
        return next;
      });
      await loadData();
      await refreshSession();
      setFeedback({ kind: "success", text: "Departments updated." });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Failed to update departments.",
      });
    } finally {
      setSavingDeptId(null);
    }
  };

  const onSaveBranch = async (userId: string) => {
    const branchId = branchChange[userId] ?? "";
    setSavingBranchId(userId);
    setFeedback(null);
    try {
      await updateUser(userId, { branchId: branchId || undefined });
      setBranchChange((previous) => {
        const next = { ...previous };
        delete next[userId];
        return next;
      });
      await loadData();
      setFeedback({ kind: "success", text: "Branch updated." });
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Branch update failed.",
      });
    } finally {
      setSavingBranchId(null);
    }
  };

  const clearAllFilters = () => {
    setFilterStatus("");
    setFilterRoleId("");
    if (isOwner) {
      setFilterBranchId("");
    }
  };

  const clearSelection = () => {
    setSelectedId(null);
    setMobileShowDetail(false);
    setPasswordEditUserId(null);
    setPinEditUserId(null);
    setPinViewUserId(null);
  };

  const closeEditor = () => {
    setMobileShowDetail(false);
    setPasswordEditUserId(null);
    setPinEditUserId(null);
    setPinViewUserId(null);
  };

  const selectUser = (user: UserRecord) => {
    if (selectedId === user.id) {
      clearSelection();
      return;
    }
    setSelectedId(user.id);
    setMobileShowDetail(false);
    setEditingName((previous) => ({ ...previous, [user.id]: user.name }));
    setRoleChange((previous) => ({
      ...previous,
      [user.id]: user.role?.id ?? "",
    }));
    setBranchChange((previous) => ({
      ...previous,
      [user.id]: user.branchId ?? "",
    }));
    setDeptChange((previous) => ({
      ...previous,
      [user.id]: user.itemTypeIds ?? [],
    }));
    setFeedback(null);
  };

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedId) ?? null,
    [users, selectedId],
  );

  useEffect(() => {
    if (!selectedId) return;
    if (users.some((u) => u.id === selectedId)) return;
    clearSelection();
  }, [users, selectedId]);

  if (!firstLoadDone) {
    return <DashboardLoading label="Loading users…" />;
  }

  if (loadFailed && users.length === 0) {
    return (
      <DashboardLoadError
        title="Could not load users"
        message={feedback?.text ?? "Failed to load users."}
        onRetry={() => {
          setFeedback(null);
          void loadData();
        }}
      />
    );
  }

  const peopleCount = users.length;

  return (
    <>
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 px-3 pt-1 sm:px-5">
        <div className="overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-white">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-3 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]">
              Staff
            </h1>
            <p className="mt-0.5 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
              {[
                filterBranchId
                  ? (branchById.get(filterBranchId)?.name ?? branchName)
                  : branches.length <= 1
                    ? branchName
                    : null,
                `${peopleCount} ${peopleCount === 1 ? "person" : "people"}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {canCreate ? (
            <Button
              type="button"
              size="sm"
              className="h-9 gap-1.5 rounded-full px-3.5 text-[13px] font-semibold shadow-none"
              disabled={roles.length === 0}
              onClick={() => {
                skipInviteDrawerResetAfterCreate.current = false;
                setInviteDrawerOpen(true);
              }}
            >
              <UserPlus className="size-3.5" aria-hidden />
              Add staff
            </Button>
          ) : null}
        </header>

        {feedback ? (
          <DashboardFeedback kind={feedback.kind} text={feedback.text} />
        ) : null}

        {!canCreate ? (
          <p
            role="note"
            className="rounded-none border border-[#9a2e16]/35 bg-[color-mix(in_srgb,#9a2e16_5%,white)] px-3 py-2 text-xs leading-relaxed text-[#9a2e16]"
          >
            You need <span className="font-mono text-[11px]">users.create</span>{" "}
            to invite users.
          </p>
        ) : null}

        <UsersTheatre
          users={users}
          roles={roles}
          branches={branches}
          branchById={branchById}
          itemTypes={itemTypes}
          currentUserId={me?.id ?? null}
          isOwner={isOwner}
          canCreate={canCreate}
          canUpdate={canUpdate}
          canAssign={canAssign}
          canDeactivate={canDeactivate}
          canReadStaffProfile={canReadStaffProfile}
          canTogglePayroll={canTogglePayroll}
          query={query}
          onQueryChange={setQuery}
          filterStatus={filterStatus}
          onFilterStatus={setFilterStatus}
          filterRoleId={filterRoleId}
          onFilterRoleId={setFilterRoleId}
          filterBranchId={filterBranchId}
          onFilterBranchId={setFilterBranchId}
          activeFilterCount={activeFilterCount}
          onClearFilters={clearAllFilters}
          selectedId={selectedId}
          selectedUser={selectedUser}
          onSelect={selectUser}
          onClearSelection={clearSelection}
          mobileShowDetail={mobileShowDetail}
          editingName={editingName}
          onEditingName={(userId, name) =>
            setEditingName((previous) => ({ ...previous, [userId]: name }))
          }
          savingNameId={savingNameId}
          onSaveName={(userId) => void onSaveName(userId)}
          roleChange={roleChange}
          onRoleChange={(userId, roleId) =>
            setRoleChange((previous) => ({ ...previous, [userId]: roleId }))
          }
          savingRoleId={savingRoleId}
          onAssignRole={(userId) => void onAssignRole(userId)}
          branchChange={branchChange}
          onBranchChange={(userId, branchId) =>
            setBranchChange((previous) => ({ ...previous, [userId]: branchId }))
          }
          savingBranchId={savingBranchId}
          onSaveBranch={(userId) => void onSaveBranch(userId)}
          deptChange={deptChange}
          onDeptChange={(userId, ids) =>
            setDeptChange((previous) => ({ ...previous, [userId]: ids }))
          }
          savingDeptId={savingDeptId}
          onSaveDepartments={(userId) => void onSaveDepartments(userId)}
          payrollInclude={payrollInclude}
          payrollSavingId={payrollSavingId}
          onTogglePayroll={(userId, include) =>
            void onTogglePayroll(userId, include)
          }
          passwordEditUserId={passwordEditUserId}
          passwordDraft={passwordDraft}
          savingPasswordId={savingPasswordId}
          onBeginPasswordEdit={beginPasswordEdit}
          onPasswordDraft={(userId, next) =>
            setPasswordDraft((previous) => ({ ...previous, [userId]: next }))
          }
          onSavePassword={(userId) => void onSavePassword(userId)}
          onClearPasswordEdit={clearPasswordEdit}
          pinEditUserId={pinEditUserId}
          pinDraft={pinDraft}
          savingPinId={savingPinId}
          onBeginPinEdit={beginPinEdit}
          onPinDraft={(userId, next) =>
            setPinDraft((previous) => ({ ...previous, [userId]: next }))
          }
          onSavePin={(userId) => void onSavePin(userId)}
          onClearPinEdit={clearPinEdit}
          pinViewUserId={pinViewUserId}
          pinViewValue={pinViewValue}
          pinRevealed={pinRevealed}
          onViewPin={(userId) => void onViewPin(userId)}
          onTogglePinReveal={(userId) =>
            setPinRevealed((previous) => ({
              ...previous,
              [userId]: !previous[userId],
            }))
          }
          onClearPinView={clearPinView}
          signingOutId={signingOutId}
          deactivatingId={deactivatingId}
          reactivatingId={reactivatingId}
          deletingId={deletingId}
          onOpenProfile={(user) => {
            setProfileUserId(user.id);
            setProfileUserLabel(`${user.name} · ${accountEmailLabel(user.email)}`);
          }}
          onForceLogout={onForceLogout}
          onDeactivate={onDeactivate}
          onReactivate={onReactivate}
          onDelete={onDelete}
          onInvite={() => {
            skipInviteDrawerResetAfterCreate.current = false;
            setInviteDrawerOpen(true);
          }}
          onEditSelected={() => {
            if (!selectedId) return;
            setMobileShowDetail(true);
          }}
          onResetPin={() => {
            if (!selectedUser) return;
            beginPinEdit(selectedUser.id);
            setMobileShowDetail(true);
          }}
          onCloseEditor={closeEditor}
        />
        </div>
        {canUpdate ? (
          <StaffPhoneRequestsPanel
            currentUserId={me?.id ?? null}
            onResolved={() => void loadData()}
          />
        ) : null}
        {canUpdate ? <ReferenceRequestsPanel /> : null}
      </div>

      {canCreate ? (
        <FormDrawer
          open={inviteDrawerOpen}
          onOpenChange={onInviteDrawerOpenChange}
          title="Add staff"
          description="Name them, choose the job, then how they sign in."
          contextLabel="Team"
          icon={<UserPlus className="size-5 text-primary" aria-hidden />}
          width="large"
          bodyLayout="fill"
          banner={
            feedback?.kind === "error" ? (
              <FormDrawerMessageBanner text={feedback.text} />
            ) : null
          }
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={creating}
                onClick={() => onInviteDrawerOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="invite-user-form"
                className="rounded-none bg-[var(--pos-primary,#0f766e)] text-white"
                disabled={creating || roles.length === 0}
              >
                {creating ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Creating…
                  </>
                ) : (
                  <>
                    <UserPlus className="size-4" aria-hidden />
                    {draft.credentialMethod === "invite" ? "Send invite" : "Add staff"}
                  </>
                )}
              </Button>
            </div>
          }
        >
          <form
            id="invite-user-form"
            className="flex h-[calc(92dvh-13.5rem)] min-h-0 w-full flex-col overflow-y-auto overscroll-contain px-5 py-4 [scrollbar-width:thin] sm:h-full sm:px-6"
            onSubmit={onCreateUser}
          >
            <div className="mx-auto flex w-full max-w-lg flex-col gap-5">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                Name
                <input
                  className={dashboardInputClass()}
                  placeholder="Their name"
                  value={draft.name}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      name: event.target.value,
                    }))
                  }
                  required
                  autoComplete="name"
                  aria-label="New staff name"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <p className="text-[13px] font-medium text-foreground">What will they do?</p>
                <div className="flex h-64 flex-col overflow-hidden rounded-[2px] border border-[var(--op-rule)]">
                  <RolePicker
                    roles={rolesToOffer}
                    business={business}
                    value={draft.roleId}
                    onChange={(roleId) => setDraft((previous) => ({ ...previous, roleId }))}
                    disabled={creating}
                  />
                </div>
              </div>

              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                Email
                <input
                  className={dashboardInputClass()}
                  placeholder="Email address"
                  type="email"
                  value={draft.email}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      email: event.target.value,
                    }))
                  }
                  required
                  autoComplete="email"
                  aria-label="New staff email"
                />
                <span className="text-[12px] font-normal text-muted-foreground">
                  Each person needs their own email.
                </span>
              </label>

              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                Shop
                <select
                  className={dashboardSelectClass()}
                  value={draft.branchId}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      branchId: event.target.value,
                    }))
                  }
                  aria-label="Shop for new staff"
                  disabled={!isOwner}
                >
                  <option value="">All shops</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>

              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-[13px] font-medium text-foreground">
                  How will they sign in?
                </legend>
                {(
                  [
                    {
                      id: "pin" as const,
                      title: "Till PIN",
                      detail: "A short number on the till.",
                    },
                    {
                      id: "password" as const,
                      title: "Password",
                      detail: "You choose it. They can sign in now.",
                    },
                    {
                      id: "invite" as const,
                      title: "Email link",
                      detail: "They set their own password.",
                    },
                  ]
                ).map((method) => {
                  const selected = draft.credentialMethod === method.id;
                  return (
                    <label
                      key={method.id}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-[2px] border px-3 py-2.5",
                        selected
                          ? "border-[var(--pos-primary,#1D4B3B)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)]"
                          : "border-[var(--op-rule)]",
                      )}
                    >
                      <input
                        type="radio"
                        name="credential-method"
                        className="mt-1 accent-[var(--pos-primary,#1D4B3B)]"
                        checked={selected}
                        onChange={() =>
                          setDraft((previous) => ({
                            ...previous,
                            credentialMethod: method.id,
                            pin: "",
                            password: "",
                            passwordConfirm: "",
                          }))
                        }
                      />
                      <span>
                        <span className="block text-[13px] font-semibold text-foreground">
                          {method.title}
                        </span>
                        <span className="block text-[12px] text-muted-foreground">
                          {method.detail}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>

              {draft.credentialMethod === "password" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                    Password
                    <input
                      className={dashboardInputClass()}
                      type="password"
                      autoComplete="new-password"
                      value={draft.password}
                      onChange={(event) =>
                        setDraft((previous) => ({
                          ...previous,
                          password: event.target.value,
                        }))
                      }
                      required
                      minLength={MIN_PASSWORD_LENGTH}
                      aria-label="Password for new staff"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                    Confirm password
                    <input
                      className={dashboardInputClass()}
                      type="password"
                      autoComplete="new-password"
                      value={draft.passwordConfirm}
                      onChange={(event) =>
                        setDraft((previous) => ({
                          ...previous,
                          passwordConfirm: event.target.value,
                        }))
                      }
                      required
                      minLength={MIN_PASSWORD_LENGTH}
                      aria-label="Confirm password for new staff"
                    />
                  </label>
                  <p className="text-[12px] text-muted-foreground sm:col-span-2">
                    At least {MIN_PASSWORD_LENGTH} characters.
                  </p>
                </div>
              ) : null}

              {draft.credentialMethod === "pin" ? (
                <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                  PIN
                  <input
                    className={dashboardInputClass()}
                    placeholder="4 to 6 digits"
                    inputMode="numeric"
                    pattern="\d{4,6}"
                    value={draft.pin}
                    onChange={(event) =>
                      setDraft((previous) => ({
                        ...previous,
                        pin: event.target.value,
                      }))
                    }
                    aria-label="Till PIN for new staff"
                  />
                  <span className="text-[12px] font-normal text-muted-foreground">
                    They need a shop selected. The PIN only works there.
                  </span>
                </label>
              ) : null}

              {serviceShop ? (
                <div className="border-t border-[var(--op-rule)] pt-4">
                  <UserPayFields
                    pay={pay}
                    onPayChange={setPay}
                    joinPayMode={draft.joinPayMode}
                    onJoinPayModeChange={(joinPayMode) => setDraft((previous) => ({ ...previous, joinPayMode }))}
                    canSetSalary={canSetSalary}
                    canSetCommission={canSetCommission}
                    disabled={creating}
                  />
                </div>
              ) : (
                <label className="flex flex-col gap-1.5 border-t border-[var(--op-rule)] pt-4 text-[13px] font-medium text-foreground">
                  First month&apos;s pay
                  <select
                    className={dashboardSelectClass()}
                    value={draft.joinPayMode}
                    onChange={(event) =>
                      setDraft((previous) => ({
                        ...previous,
                        joinPayMode: event.target.value as JoinPayMode,
                      }))
                    }
                    aria-label="First month pay for new staff"
                  >
                    {JOIN_PAY_MODES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-[12px] font-normal text-muted-foreground">
                    {JOIN_PAY_MODES.find((option) => option.value === draft.joinPayMode)?.hint}
                  </span>
                </label>
              )}
            </div>
          </form>
        </FormDrawer>
      ) : null}

      <StaffProfileDrawer
        open={profileUserId != null}
        onOpenChange={(open) => {
          if (!open) {
            setProfileUserId(null);
            setProfileUserLabel("");
            if (searchParams.get("profile")) {
              router.replace(APP_ROUTES.users, { scroll: false });
            }
          }
        }}
        userId={profileUserId}
        userLabel={profileUserLabel}
        permissions={me?.permissions}
      />

      <AssignDepartmentsModal
        open={deptAssignUserId != null}
        onOpenChange={(open) => {
          if (!open) setDeptAssignUserId(null);
        }}
        userName={
          users.find((u) => u.id === deptAssignUserId)?.name?.trim() || ""
        }
        departments={itemTypes}
        selectedIds={deptAssignDraft}
        onToggle={(id) =>
          setDeptAssignDraft((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
          )
        }
        onSave={() => void onSaveDepartmentAssignModal()}
        saving={deptAssignSaving}
      />
    </>
  );
}
