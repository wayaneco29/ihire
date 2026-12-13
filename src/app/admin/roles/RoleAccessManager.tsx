"use client";

import { useEffect } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { yupResolver } from "@hookform/resolvers/yup";
import { message, Popconfirm } from "antd";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { FormInput, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { ROLE_LABELS, USER_ROLES, type UserRole } from "@/constants/roles";
import { useAuth } from "@/context/AuthContext";
import type { PublicViews } from "@/types/database-views";
import { grantAccountRole, revokeAccountRole } from "./actions";
import {
  roleGrantSchema,
  roleSearchSchema,
  type RoleGrantValues,
  type RoleSearchValues,
} from "./schema";

type Account = PublicViews["v_super_admin_role_accounts"]["Row"];
type RoleActionResult = Awaited<ReturnType<typeof grantAccountRole>>;

function normalizeRole(value: string): UserRole | null {
  if (value === "ADMIN") return "SUPER_ADMIN";
  return USER_ROLES.includes(value as UserRole) ? (value as UserRole) : null;
}

function labelForRole(role: string) {
  const normalizedRole = normalizeRole(role);
  return normalizedRole ? ROLE_LABELS[normalizedRole] : role;
}

function RoleGrantEditor({
  account,
  currentProfileId,
  refreshProfile,
  onResult,
}: {
  account: Account;
  currentProfileId: string;
  refreshProfile: () => Promise<void>;
  onResult: (result: RoleActionResult) => void;
}) {
  const router = useRouter();
  const existingRoles = new Set(
    [account.default_role, ...account.roles]
      .map(normalizeRole)
      .filter((role): role is UserRole => role !== null),
  );
  const availableRoles = USER_ROLES.filter((role) =>
    role !== "DEPED_EMPLOYEE"
      && role !== "EVALUATOR"
      && role !== "SCHOOL_HEAD"
      && !existingRoles.has(role),
  );
  const { control, handleSubmit, reset, formState: { isSubmitting } } = useForm<RoleGrantValues>({
    resolver: yupResolver(roleGrantSchema),
    defaultValues: {
      profileId: account.profile_id,
      role: availableRoles[0] ?? "APPLICANT",
    },
  });

  useEffect(() => {
    reset({
      profileId: account.profile_id,
      role: availableRoles[0] ?? "APPLICANT",
    });
  }, [account.default_role, account.profile_id, account.roles, reset]);

  const submit = handleSubmit(async (values) => {
    const result = await grantAccountRole(values);
    onResult(result);
    if (result.success) {
      router.refresh();
      if (values.profileId === currentProfileId) await refreshProfile();
    }
  });

  if (availableRoles.length === 0) {
    return <p className="text-sm text-muted">All available roles are granted.</p>;
  }

  return (
    <form className="flex min-w-[320px] items-end gap-2" onSubmit={submit}>
      <FormSelect
        control={control}
        label={`Add a role to ${account.email}`}
        name="role"
        options={availableRoles.map((role) => ({ label: ROLE_LABELS[role], value: role }))}
        required
      />
      <Button
        className="mb-px shrink-0"
        disabled={isSubmitting}
        loading={isSubmitting}
        type="submit"
        variant="filled"
      >
        Grant role
      </Button>
    </form>
  );
}

export function RoleAccessManager({
  accounts,
  currentProfileId,
}: {
  accounts: Account[];
  currentProfileId: string;
}) {
  const { refreshProfile } = useAuth();
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const { control } = useForm<RoleSearchValues>({
    resolver: yupResolver(roleSearchSchema),
    defaultValues: { search: "" },
  });
  const query = useWatch({ control, name: "search" }) ?? "";
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredAccounts = accounts.filter((account) =>
    account.email.toLocaleLowerCase().includes(normalizedQuery)
    || account.roles.some((role) => labelForRole(role).toLocaleLowerCase().includes(normalizedQuery)),
  );

  function showRoleResult(result: RoleActionResult) {
    if (result.success) messageApi.success(result.message);
    else messageApi.error(result.message);
  }

  async function removeRole(profileId: string, role: UserRole) {
    const result = await revokeAccountRole({ profileId, role });
    showRoleResult(result);
    if (result.success) {
      router.refresh();
      if (profileId === currentProfileId) await refreshProfile();
    }
  }

  return (
    <section className="space-y-5">
      {contextHolder}
      <div className="max-w-md">
        <FormInput
          control={control}
          label="Search accounts"
          name="search"
          placeholder="Search by email or role"
          type="search"
        />
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-panel">
        <table className="w-full min-w-[880px] border-collapse text-left text-sm">
          <thead className="bg-panel-muted text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Account</th>
              <th className="px-4 py-3 font-semibold">Default workspace</th>
              <th className="px-4 py-3 font-semibold">Granted roles</th>
              <th className="px-4 py-3 font-semibold">Add role</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filteredAccounts.map((account) => (
              <tr className="align-top" key={account.profile_id}>
                <td className="px-4 py-4 font-medium text-ink">{account.email}</td>
                <td className="px-4 py-4 text-muted">{labelForRole(account.default_role)}</td>
                <td className="px-4 py-4">
                  <div className="flex max-w-[420px] flex-wrap items-center gap-2">
                    {account.roles.map((value) => {
                      const role = normalizeRole(value);
                      const canRemove = role !== null
                        && role !== "SCHOOL_HEAD"
                        && account.roles.length > 1
                        && !(account.profile_id === currentProfileId && role === "SUPER_ADMIN");
                      return (
                        <div className="inline-flex items-center gap-1" key={value}>
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
                              role === "SUPER_ADMIN"
                                ? "border-status-info-fg/20 bg-status-info-bg text-status-info-fg"
                                : "border-line bg-panel-muted text-muted"
                            }`}
                          >
                            {labelForRole(value)}
                          </span>
                          {canRemove && role && (
                            <Popconfirm
                              cancelText="Keep role"
                              description="The account must keep at least one role. DepEd employees keep Ranking Up access even if the Applicant role is removed."
                              okText="Remove role"
                              onConfirm={() =>
                                removeRole(account.profile_id, role)
                              }
                              title={`Remove ${labelForRole(value)} from ${account.email}?`}
                            >
                              <Button
                                aria-label={`Remove ${labelForRole(value)} role from ${account.email}`}
                                className="min-h-8 px-2 text-xs"
                                icon={<XMarkIcon className="size-4" />}
                                type="button"
                                variant="ghost"
                              />
                            </Popconfirm>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </td>
                <td className="px-4 py-4">
                  <RoleGrantEditor
                    account={account}
                    currentProfileId={currentProfileId}
                    onResult={showRoleResult}
                    refreshProfile={refreshProfile}
                  />
                </td>
              </tr>
            ))}
            {filteredAccounts.length === 0 && (
              <tr>
                <td className="px-4 py-8 text-center text-muted" colSpan={4}>
                  No accounts match this search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
