"use client";

import { accountEmailLabel, accountHandle } from "@/lib/team-accounts";
import { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  Hash,
  IdCard,
  KeyRound,
  Loader2,
  LogOut,
  Pencil,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users as UsersIcon,
  UserX,
} from "lucide-react";

import {
  dashboardHintClass,
  dashboardInputClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { FormDrawer } from "@/components/form-drawer";
import { Button } from "@/components/ui/button";
import { useMediaLg } from "@/hooks/use-media-lg";
import type { BranchRecord, RoleRecord, UserRecord } from "@/lib/api";
import { cn } from "@/lib/utils";

function userInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function roleUsesDepartmentAssignments(roleKey?: string): boolean {
  return roleKey?.trim().toLowerCase() === "grocery_clerk";
}

function departmentHeadRoleLabel(roleName?: string, roleKey?: string): string {
  if (roleKey?.trim().toLowerCase() === "grocery_clerk") {
    return "Department Head";
  }
  return roleName?.trim() || "Role";
}

function isProtectedFromDelete(roleKey?: string): boolean {
  const key = roleKey?.trim().toLowerCase();
  return key === "owner" || key === "admin";
}

function isSuspendedStatus(status: string): boolean {
  return status.trim().toLowerCase() === "suspended";
}

function ActionIconButton({
  label,
  onClick,
  icon: Icon,
  disabled,
  tone = "default",
  spinning,
}: {
  label: string;
  onClick: () => void;
  icon: typeof Pencil;
  disabled?: boolean;
  tone?: "default" | "danger";
  spinning?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-none transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45",
        "disabled:pointer-events-none disabled:opacity-40",
        tone === "danger"
          ? "text-destructive hover:bg-destructive/10"
          : "text-muted-foreground hover:bg-background hover:text-foreground",
      )}
      aria-label={label}
      title={label}
    >
      <Icon
        className={cn("size-3.5", spinning && "animate-spin")}
        aria-hidden
      />
    </button>
  );
}

function ReactivateUserButton({
  busy,
  disabled = false,
  onClick,
  label,
}: {
  busy: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <Button
      type="button"
      size="sm"
      className="h-8 gap-1.5 rounded-none px-3 text-xs shadow-none"
      disabled={busy || disabled}
      aria-label={label}
      onClick={onClick}
    >
      {busy ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <UserCheck className="size-3.5" aria-hidden />
      )}
      Reactivate
    </Button>
  );
}

export type UsersTheatreProps = {
  users: UserRecord[];
  roles: RoleRecord[];
  branches: BranchRecord[];
  branchById: Map<string, BranchRecord>;
  itemTypes: ReadonlyArray<{ id: string; label: string; active: boolean }>;
  currentUserId: string | null;
  isOwner: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canAssign: boolean;
  canDeactivate: boolean;
  canReadStaffProfile: boolean;
  canTogglePayroll: boolean;

  query: string;
  onQueryChange: (value: string) => void;
  filterStatus: string;
  onFilterStatus: (value: string) => void;
  filterRoleId: string;
  onFilterRoleId: (value: string) => void;
  filterBranchId: string;
  onFilterBranchId: (value: string) => void;
  activeFilterCount: number;
  onClearFilters: () => void;

  selectedId: string | null;
  selectedUser: UserRecord | null;
  onSelect: (user: UserRecord) => void;
  onClearSelection: () => void;
  mobileShowDetail: boolean;

  editingName: Record<string, string>;
  onEditingName: (userId: string, name: string) => void;
  savingNameId: string | null;
  onSaveName: (userId: string) => void;

  roleChange: Record<string, string>;
  onRoleChange: (userId: string, roleId: string) => void;
  savingRoleId: string | null;
  onAssignRole: (userId: string) => void;

  branchChange: Record<string, string>;
  onBranchChange: (userId: string, branchId: string) => void;
  savingBranchId: string | null;
  onSaveBranch: (userId: string) => void;

  deptChange: Record<string, string[]>;
  onDeptChange: (userId: string, ids: string[]) => void;
  savingDeptId: string | null;
  onSaveDepartments: (userId: string) => void;

  payrollInclude: Record<string, boolean>;
  payrollSavingId: string | null;
  onTogglePayroll: (userId: string, include: boolean) => void;

  passwordEditUserId: string | null;
  passwordDraft: Record<string, { password: string; confirm: string }>;
  savingPasswordId: string | null;
  onBeginPasswordEdit: (userId: string) => void;
  onPasswordDraft: (
    userId: string,
    next: { password: string; confirm: string },
  ) => void;
  onSavePassword: (userId: string) => void;
  onClearPasswordEdit: (userId: string) => void;

  pinEditUserId: string | null;
  pinDraft: Record<string, { pin: string; confirm: string }>;
  savingPinId: string | null;
  onBeginPinEdit: (userId: string) => void;
  onPinDraft: (userId: string, next: { pin: string; confirm: string }) => void;
  onSavePin: (userId: string) => void;
  onClearPinEdit: (userId: string) => void;

  pinViewUserId: string | null;
  pinViewValue: Record<
    string,
    { loading: boolean; pin: string | null; message: string | null }
  >;
  pinRevealed: Record<string, boolean>;
  onViewPin: (userId: string) => void;
  onTogglePinReveal: (userId: string) => void;
  onClearPinView: (userId: string) => void;

  signingOutId: string | null;
  deactivatingId: string | null;
  reactivatingId: string | null;
  deletingId: string | null;
  onOpenProfile: (user: UserRecord) => void;
  onForceLogout: (userId: string, email: string) => void;
  onDeactivate: (userId: string) => void;
  onReactivate: (userId: string) => void;
  onDelete: (userId: string, email: string) => void;
  onInvite: () => void;
  onEditSelected: () => void;
  onResetPin: () => void;
  onCloseEditor: () => void;
};

export function UsersTheatre(props: UsersTheatreProps) {
  const {
    users,
    query,
    onQueryChange,
    selectedId,
    selectedUser,
    onSelect,
    mobileShowDetail,
    canCreate,
    onEditSelected,
    onResetPin,
  } = props;

  const isLg = useMediaLg();
  const [lens, setLens] = useState<"" | "active" | "nopin">("");
  const mobileDetailOpen = mobileShowDetail && !!selectedUser;

  const teamCounts = useMemo(() => {
    const rolesSeen = new Set<string>();
    let active = 0;
    let withPin = 0;
    let admins = 0;
    for (const user of users) {
      if (user.status === "active") active += 1;
      if (user.hasPin === true) withPin += 1;
      const roleKey = user.role?.key?.trim().toLowerCase() ?? "";
      const roleName = user.role?.name?.trim().toLowerCase() ?? "";
      if (roleKey === "admin" || roleName === "admin") admins += 1;
      rolesSeen.add(user.role?.id ?? user.role?.name ?? "none");
    }
    return {
      active,
      withPin,
      admins,
      roles: rolesSeen.size,
      noPin: users.length - withPin,
    };
  }, [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((user) => {
      if (lens === "active" && user.status !== "active") return false;
      if (lens === "nopin" && user.hasPin === true) return false;
      if (!q) return true;
      const hay = `${user.name} ${departmentHeadRoleLabel(user.role?.name, user.role?.key)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [users, query, lens]);

  const roster = (opts?: { fill?: boolean }) => {
    const fill = opts?.fill ?? false;
    return (
      <div
        className={cn(
          "flex min-h-0 flex-col",
          fill ? "h-full bg-transparent" : "bg-white",
        )}
      >
        <div
          className={cn(
            "shrink-0 space-y-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2.5 py-2 sm:px-3",
            fill ? "bg-transparent" : "sticky top-0 z-[1] bg-white",
          )}
        >
          <label className="relative block min-w-0">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              className={cn(
                dashboardInputClass(),
                "h-9 pl-7 text-[13px] lg:h-8 lg:text-[12px]",
              )}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search by name or role"
              aria-label="Search staff"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "", label: "All", count: users.length },
                { id: "active", label: "Active", count: teamCounts.active },
                { id: "nopin", label: "No PIN", count: teamCounts.noPin },
              ] as const
            ).map((opt) => {
              const active = lens === opt.id;
              return (
                <button
                  key={opt.id || "all"}
                  type="button"
                  onClick={() => setLens(opt.id)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold",
                    active
                      ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                      : "border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-foreground",
                  )}
                >
                  {opt.label}
                  <span className="tabular-nums">{opt.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={cn(
            "min-h-0",
            fill ? "flex-1 overflow-y-auto overscroll-contain" : null,
          )}
        >
          {users.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <UsersIcon
                className="mx-auto size-7 text-muted-foreground/60"
                aria-hidden
              />
              <p className="mt-2 text-[14px] font-semibold text-foreground">
                No one here yet
              </p>
              <p className={cn(dashboardHintClass(), "mx-auto mt-1 max-w-[16rem]")}>
                {canCreate
                  ? "Add someone to get the team started."
                  : "Ask an admin to invite staff."}
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <p className={cn(dashboardHintClass(), "px-3 py-8 text-center")}>
              {query.trim()
                ? `No people match “${query.trim()}”.`
                : "No one matches these filters."}
            </p>
          ) : (
            <ul>
              {filtered.map((user) => {
                const active = selectedId === user.id;
                const roleLabel = user.role
                  ? departmentHeadRoleLabel(user.role.name, user.role.key)
                  : "No role";
                const statusLabel =
                  user.status === "active"
                    ? "Active"
                    : user.status.charAt(0).toUpperCase() + user.status.slice(1);
                return (
                  <li key={user.id} className="border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]">
                    <button
                      type="button"
                      onClick={() => onSelect(user)}
                      className={cn(
                        "grid w-full grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_4.75rem] items-center gap-3 px-3 py-2.5 text-left",
                        active
                          ? "bg-[#e8eef6]"
                          : "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2.5%,white)]",
                      )}
                    >
                      <span
                        className="grid size-8 place-items-center rounded-full bg-[color-mix(in_srgb,var(--order-ink,#15231f)_6%,white)] text-[11px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)]"
                        aria-hidden
                      >
                        {userInitials(user.name)}
                      </span>
                      <span className="truncate text-[13px] font-semibold text-foreground">
                        {user.name}
                      </span>
                      <span className="truncate text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_72%,transparent)]">
                        {roleLabel}
                      </span>
                      <span
                        className={cn(
                          "text-right text-[13px]",
                          user.status === "active"
                            ? "text-foreground"
                            : "font-semibold text-[#9a2e16]",
                        )}
                      >
                        {statusLabel}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  };

  const selectedBranchName = selectedUser
    ? (props.branchById.get(selectedUser.branchId ?? "")?.name ?? null)
    : null;
  const selectedRole = selectedUser?.role
    ? departmentHeadRoleLabel(selectedUser.role.name, selectedUser.role.key)
    : "No role";
  const selectedStatus = selectedUser
    ? selectedUser.status === "active"
      ? "Active"
      : selectedUser.status.charAt(0).toUpperCase() + selectedUser.status.slice(1)
    : "";
  const canEdit = props.canUpdate || props.canAssign;
  const canResetPin = props.canUpdate;

  const glance = (
    <div className="flex flex-col gap-5 p-5">
      <div>
        <p className="text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Team at a glance
        </p>
        <p className="mt-1 text-[1.7rem] font-semibold tracking-[-0.03em] text-[var(--order-ink,#121A16)]">
          {teamCounts.active} active
        </p>
        <p className="mt-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Across {teamCounts.roles} {teamCounts.roles === 1 ? "role" : "roles"}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-[color-mix(in_srgb,var(--order-ink,#121A16)_4%,white)] px-3 py-2.5">
          <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            Admins
          </p>
          <p className="mt-1 text-[1.25rem] font-semibold tabular-nums text-[var(--order-ink,#121A16)]">
            {teamCounts.admins}
          </p>
        </div>
        <div className="bg-[color-mix(in_srgb,var(--order-ink,#121A16)_4%,white)] px-3 py-2.5">
          <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            PIN set
          </p>
          <p className="mt-1 text-[1.25rem] font-semibold tabular-nums text-[var(--order-ink,#121A16)]">
            {teamCounts.withPin} of {users.length}
          </p>
        </div>
      </div>
      {selectedUser ? (
        <div className="border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] pt-4">
          <p className="text-[15px] font-semibold tracking-[-0.02em] text-foreground">
            {selectedUser.name}
          </p>
          <p className="mt-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            {[selectedRole, selectedBranchName, selectedStatus].filter(Boolean).join(" · ")}
          </p>
          {canEdit || canResetPin ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {canEdit ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 rounded-full px-3 text-[13px] shadow-none"
                  onClick={onEditSelected}
                >
                  <Pencil className="size-3.5" aria-hidden />
                  Edit
                </Button>
              ) : null}
              {canResetPin ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 rounded-full px-3 text-[13px] shadow-none"
                  onClick={onResetPin}
                >
                  <KeyRound className="size-3.5" aria-hidden />
                  Reset PIN
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] pt-4 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Select someone to edit their role or PIN.
        </p>
      )}
    </div>
  );

  return (
    <div
      className={cn(
        "grid min-h-0",
        isLg
          ? "h-[min(80dvh,52rem)] grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]"
          : "grid-cols-1",
      )}
    >
      <div className="flex min-h-0 flex-col overflow-hidden border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] lg:border-r">
        {roster({ fill: true })}
      </div>
      <aside className="min-h-0 overflow-y-auto border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white lg:border-t-0">
        {glance}
      </aside>

      <FormDrawer
        open={mobileDetailOpen}
        onOpenChange={(open) => {
          if (!open) props.onCloseEditor();
        }}
        contextLabel="Edit"
        title={selectedUser?.name ?? "Person"}
        description="Change their job, shop, or how they sign in."
        headerDensity="compact"
        bodyLayout="fill"
        appearance="sharp"
      >
        {selectedUser ? (
          <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white">
            <UserInspectPanel user={selectedUser} {...props} />
          </div>
        ) : null}
      </FormDrawer>
    </div>
  );
}

function UserInspectPanel({
  user,
  ...props
}: UsersTheatreProps & { user: UserRecord }) {
  const {
    canUpdate,
    canAssign,
    canDeactivate,
    canReadStaffProfile,
    canTogglePayroll,
    roles,
    branches,
    itemTypes,
    currentUserId,
    editingName,
    onEditingName,
    savingNameId,
    onSaveName,
    roleChange,
    onRoleChange,
    savingRoleId,
    onAssignRole,
    branchChange,
    onBranchChange,
    savingBranchId,
    onSaveBranch,
    deptChange,
    onDeptChange,
    savingDeptId,
    onSaveDepartments,
    payrollInclude,
    payrollSavingId,
    onTogglePayroll,
    passwordEditUserId,
    passwordDraft,
    savingPasswordId,
    onBeginPasswordEdit,
    onPasswordDraft,
    onSavePassword,
    onClearPasswordEdit,
    pinEditUserId,
    pinDraft,
    savingPinId,
    onBeginPinEdit,
    onPinDraft,
    onSavePin,
    onClearPinEdit,
    pinViewUserId,
    pinViewValue,
    pinRevealed,
    onViewPin,
    onTogglePinReveal,
    onClearPinView,
    signingOutId,
    deactivatingId,
    reactivatingId,
    deletingId,
    onOpenProfile,
    onForceLogout,
    onDeactivate,
    onReactivate,
    onDelete,
  } = props;

  const nameDraft = editingName[user.id] ?? user.name;
  const roleDraft = roleChange[user.id] ?? user.role?.id ?? "";
  const branchDraft = branchChange[user.id] ?? user.branchId ?? "";
  const nameDirty = nameDraft.trim() !== user.name.trim();
  const roleDirty = roleDraft !== (user.role?.id ?? "");
  const branchDirty = branchDraft !== (user.branchId ?? "");
  const usesDepartments = roleUsesDepartmentAssignments(user.role?.key);
  const deptDraft = deptChange[user.id] ?? user.itemTypeIds ?? [];
  const deptDirty =
    JSON.stringify([...deptDraft].sort()) !==
    JSON.stringify([...(user.itemTypeIds ?? [])].sort());
  const identityDirty =
    (canUpdate && nameDirty) ||
    (canAssign && roleDirty) ||
    (canUpdate && branchDirty) ||
    (canUpdate && usesDepartments && deptDirty);
  const savingIdentity =
    savingNameId === user.id ||
    savingRoleId === user.id ||
    savingBranchId === user.id ||
    savingDeptId === user.id;

  const saveIdentity = async () => {
    if (canUpdate && nameDirty) await onSaveName(user.id);
    if (canAssign && roleDirty) await onAssignRole(user.id);
    if (canUpdate && branchDirty) await onSaveBranch(user.id);
    if (canUpdate && usesDepartments && deptDirty) await onSaveDepartments(user.id);
  };

  const labelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of itemTypes) {
      map.set(t.id, t.label?.trim() || t.id);
    }
    return map;
  }, [itemTypes]);

  const FieldLabel = ({ children }: { children: React.ReactNode }) => (
    <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
      {children}
    </span>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
        <p className="text-[13px] text-muted-foreground">
          {accountEmailLabel(user.email)}
          {" · "}
          <span className="capitalize">{user.status}</span>
          {user.hasPin ? " · PIN set" : " · No PIN"}
        </p>
        {canUpdate && isSuspendedStatus(user.status) ? (
          <ReactivateUserButton
            busy={reactivatingId === user.id}
            disabled={deletingId === user.id}
            label={`Reactivate ${accountHandle(user)}`}
            onClick={() => onReactivate(user.id)}
          />
        ) : null}
        {canUpdate || canAssign ? (
          <section className="space-y-3">
            {canUpdate ? (
              <label className="block space-y-1">
                <FieldLabel>Name</FieldLabel>
                <input
                  className={cn(dashboardInputClass(), "h-9 text-[13px]")}
                  value={nameDraft}
                  onChange={(e) => onEditingName(user.id, e.target.value)}
                />
              </label>
            ) : null}

            {canAssign ? (
              <label className="block space-y-1">
                <FieldLabel>Job</FieldLabel>
                <select
                  className={cn(dashboardSelectClass(), "h-9 text-[13px]")}
                  value={roleDraft}
                  onChange={(e) => onRoleChange(user.id, e.target.value)}
                >
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {departmentHeadRoleLabel(role.name, role.key)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {canUpdate ? (
              <label className="block space-y-1">
                <FieldLabel>Shop</FieldLabel>
                <select
                  className={cn(dashboardSelectClass(), "h-9 text-[13px]")}
                  value={branchDraft}
                  onChange={(e) => onBranchChange(user.id, e.target.value)}
                >
                  <option value="">All shops</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {canUpdate && usesDepartments ? (
              <div className="space-y-1.5">
                <FieldLabel>Departments</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
              {itemTypes
                .filter((t) => t.active || deptDraft.includes(t.id))
                .map((t) => {
                  const on = deptDraft.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        const next = on
                          ? deptDraft.filter((id) => id !== t.id)
                          : [...deptDraft, t.id];
                        onDeptChange(user.id, next);
                      }}
                      className={cn(
                        "border px-1.5 py-0.5 text-[10px] font-semibold tracking-[-0.02em]",
                        on
                          ? "border-[var(--pos-primary,#0f766e)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_10%,white)] text-[var(--pos-primary,#0f766e)]"
                          : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-muted-foreground",
                      )}
                    >
                      {labelById.get(t.id) ?? t.label}
                    </button>
                  );
                })}
            </div>
            {deptDraft.length === 0 ? (
              <p className="text-[12px] text-[#9a2e16]">
                None selected. This person will not see any products.
              </p>
            ) : null}
              </div>
            ) : null}

            <Button
              type="button"
              size="sm"
              className="h-9 rounded-[2px] px-3 text-[13px] shadow-none"
              disabled={!identityDirty || savingIdentity}
              onClick={() => void saveIdentity()}
            >
              {savingIdentity ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : null}
              Save changes
            </Button>
          </section>
        ) : (
          <p className={dashboardHintClass()}>
            You can view this person, but you need write access to edit them.
          </p>
        )}

        {canTogglePayroll && user.role?.key !== "buyer" ? (
          <label className="flex cursor-pointer items-center justify-between gap-2 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2 py-2">
            <span className="text-[12px] font-semibold tracking-[-0.015em] text-foreground">
              Include in payroll
            </span>
            <input
              type="checkbox"
              className="size-4 accent-[var(--pos-primary,#0f766e)]"
              checked={payrollInclude[user.id] !== false}
              disabled={payrollSavingId === user.id}
              aria-label={`Include ${accountHandle(user)} in payroll`}
              onChange={(e) => onTogglePayroll(user.id, e.target.checked)}
            />
          </label>
        ) : null}

        {canUpdate && passwordEditUserId === user.id ? (
          <section className="space-y-1.5 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] p-2">
            <FieldLabel>Change password</FieldLabel>
            <input
              type="password"
              autoComplete="new-password"
              className={cn(dashboardInputClass(), "h-8 text-[13px]")}
              placeholder="New password"
              value={passwordDraft[user.id]?.password ?? ""}
              onChange={(e) =>
                onPasswordDraft(user.id, {
                  password: e.target.value,
                  confirm: passwordDraft[user.id]?.confirm ?? "",
                })
              }
            />
            <input
              type="password"
              autoComplete="new-password"
              className={cn(dashboardInputClass(), "h-8 text-[13px]")}
              placeholder="Confirm"
              value={passwordDraft[user.id]?.confirm ?? ""}
              onChange={(e) =>
                onPasswordDraft(user.id, {
                  password: passwordDraft[user.id]?.password ?? "",
                  confirm: e.target.value,
                })
              }
            />
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1 rounded-none px-2.5 text-xs shadow-none"
                disabled={savingPasswordId === user.id}
                onClick={() => onSavePassword(user.id)}
              >
                {savingPasswordId === user.id ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <Save className="size-3" aria-hidden />
                )}
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 rounded-none px-2 text-xs"
                disabled={savingPasswordId === user.id}
                onClick={() => onClearPasswordEdit(user.id)}
              >
                Cancel
              </Button>
            </div>
          </section>
        ) : null}

        {canUpdate && pinEditUserId === user.id ? (
          <section className="space-y-1.5 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] p-2">
            <FieldLabel>New till PIN</FieldLabel>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className={cn(
                dashboardInputClass(),
                "h-8 font-mono text-[13px] tracking-widest",
              )}
              placeholder="PIN 4–6"
              value={pinDraft[user.id]?.pin ?? ""}
              onChange={(e) =>
                onPinDraft(user.id, {
                  pin: e.target.value.replace(/\D/g, ""),
                  confirm: pinDraft[user.id]?.confirm ?? "",
                })
              }
            />
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className={cn(
                dashboardInputClass(),
                "h-8 font-mono text-[13px] tracking-widest",
              )}
              placeholder="Confirm"
              value={pinDraft[user.id]?.confirm ?? ""}
              onChange={(e) =>
                onPinDraft(user.id, {
                  pin: pinDraft[user.id]?.pin ?? "",
                  confirm: e.target.value.replace(/\D/g, ""),
                })
              }
            />
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1 rounded-none px-2.5 text-xs shadow-none"
                disabled={savingPinId === user.id}
                onClick={() => onSavePin(user.id)}
              >
                {savingPinId === user.id ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <Save className="size-3" aria-hidden />
                )}
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 rounded-none px-2 text-xs"
                disabled={savingPinId === user.id}
                onClick={() => onClearPinEdit(user.id)}
              >
                Cancel
              </Button>
            </div>
          </section>
        ) : null}

        {canUpdate && pinViewUserId === user.id ? (
          <section className="space-y-1.5 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] p-2">
            <FieldLabel>PIN</FieldLabel>
            {pinViewValue[user.id]?.loading ? (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" aria-hidden />
                Loading…
              </div>
            ) : pinViewValue[user.id]?.pin ? (
              <div className="flex items-center gap-1">
                <p className="font-mono text-base font-semibold tracking-[0.3em] text-foreground">
                  {pinRevealed[user.id]
                    ? pinViewValue[user.id]?.pin
                    : "•".repeat(pinViewValue[user.id]?.pin?.length ?? 4)}
                </p>
                <ActionIconButton
                  icon={pinRevealed[user.id] ? EyeOff : Eye}
                  label={pinRevealed[user.id] ? "Hide PIN" : "Show PIN"}
                  onClick={() => onTogglePinReveal(user.id)}
                />
              </div>
            ) : (
              <p className="text-[11px] leading-snug text-muted-foreground">
                {pinViewValue[user.id]?.message ?? "PIN unavailable."}
              </p>
            )}
            <div className="flex gap-1.5">
              {!pinViewValue[user.id]?.loading && !pinViewValue[user.id]?.pin ? (
                <Button
                  type="button"
                  size="sm"
                  className="h-7 gap-1 rounded-none px-2.5 text-xs shadow-none"
                  onClick={() => onBeginPinEdit(user.id)}
                >
                  <Hash className="size-3" aria-hidden />
                  Set PIN
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 rounded-none px-2 text-xs"
                onClick={() => onClearPinView(user.id)}
              >
                Close
              </Button>
            </div>
          </section>
        ) : null}
      </div>

      {(canUpdate || canDeactivate || canReadStaffProfile) &&
      passwordEditUserId !== user.id &&
      pinEditUserId !== user.id &&
      pinViewUserId !== user.id ? (
        <div className="grid max-h-[46%] shrink-0 grid-cols-2 gap-1.5 overflow-y-auto overscroll-contain border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 py-2.5">
          <p className="col-span-2 px-1 text-[13px] font-medium text-foreground">Sign-in</p>
          {canUpdate ? (
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-2.5 text-left text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)]"
              onClick={() => onBeginPasswordEdit(user.id)}
            >
              <KeyRound className="size-3.5" aria-hidden />
              Change password
            </button>
          ) : null}
          {canUpdate ? (
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-2.5 text-left text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)]"
              onClick={() => onBeginPinEdit(user.id)}
            >
              <Hash className="size-3.5" aria-hidden />
              {user.hasPin ? "Reset PIN" : "Set a PIN"}
            </button>
          ) : null}
          {canUpdate && user.hasPin ? (
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-2.5 text-left text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)]"
              onClick={() => onViewPin(user.id)}
            >
              <Eye className="size-3.5" aria-hidden />
              Show PIN
            </button>
          ) : null}
          {canReadStaffProfile ? (
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-2.5 text-left text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)]"
              onClick={() => onOpenProfile(user)}
            >
              <IdCard className="size-3.5" aria-hidden />
              Staff profile
            </button>
          ) : null}
          {canUpdate && user.id !== currentUserId ? (
            <button
              type="button"
              className="col-span-2 flex min-h-11 w-full items-center gap-2 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-2.5 text-left text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)] disabled:opacity-50"
              disabled={signingOutId === user.id}
              onClick={() => onForceLogout(user.id, accountHandle(user))}
            >
              {signingOutId === user.id ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <LogOut className="size-3.5" aria-hidden />
              )}
              Sign out of every device
            </button>
          ) : null}
          {canDeactivate && !isSuspendedStatus(user.status) ? (
            <button
              type="button"
              className="col-span-2 flex min-h-11 w-full items-center gap-2 rounded-[2px] border border-[#9a2e16]/25 px-2.5 text-left text-[13px] font-medium text-[#9a2e16] hover:bg-[#9a2e16]/5 disabled:opacity-50"
              disabled={deactivatingId === user.id || deletingId === user.id}
              onClick={() => onDeactivate(user.id)}
            >
              {deactivatingId === user.id ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <UserX className="size-3.5" aria-hidden />
              )}
              Deactivate
            </button>
          ) : null}
          {canDeactivate &&
          user.id !== currentUserId &&
          !isProtectedFromDelete(user.role?.key) ? (
            <button
              type="button"
              className="col-span-2 flex min-h-11 w-full items-center gap-2 rounded-[2px] border border-[#9a2e16]/25 px-2.5 text-left text-[13px] font-medium text-[#9a2e16] hover:bg-[#9a2e16]/5 disabled:opacity-50"
              disabled={
                deletingId === user.id ||
                deactivatingId === user.id ||
                reactivatingId === user.id
              }
              onClick={() => onDelete(user.id, accountHandle(user))}
            >
              {deletingId === user.id ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Trash2 className="size-3.5" aria-hidden />
              )}
              Remove from the team
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
