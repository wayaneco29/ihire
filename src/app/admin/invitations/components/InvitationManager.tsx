"use client";

import { useState, useTransition } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, message, Pagination, Popconfirm } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormInput, FormRadio } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterTabs } from "@/components/ui/FilterTabs";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { ROLE_LABELS, type UserRole } from "@/constants/roles";
import type { Tables } from "@/types/database";
import {
  createInvitation,
  resendInvitation,
  revokeInvitation,
} from "../actions";
import { roleSearchSchema, type RoleSearchValues } from "../../roles/schema";
import { invitationSchema, type InvitationValues } from "../schema";

type Invitation = Pick<
  Tables<"invitations">,
  | "id"
  | "email"
  | "role"
  | "created_at"
  | "expires_at"
  | "accepted_at"
  | "revoked_at"
>;
type InvitationStatus = "Pending" | "Accepted" | "Expired" | "Revoked";
type HistoryFilter = "All" | InvitationStatus;
type RowActionResult =
  | Awaited<ReturnType<typeof revokeInvitation>>
  | Awaited<ReturnType<typeof resendInvitation>>;

const INVITATION_ROLES: {
  value: InvitationValues["role"];
  title: string;
  description: string;
}[] = [
  {
    value: "DIVISION_ASSESSOR",
    title: "Division Office Assessor",
    description: "Scores assigned non-teaching applications",
  },
  {
    value: "DOCUMENT_REVIEWER",
    title: "Document reviewer",
    description: "Checks submitted documents",
  },
  {
    value: "HR",
    title: "HR",
    description: "Posts job openings and criteria; views applicant records",
  },
  {
    value: "ASDS",
    title: "Assistant School Division Superintendent",
    description: "Views applicant applications and PDS records",
  },
  {
    value: "SDS",
    title: "School Division Superintendent",
    description: "Reviews applicants and makes hiring decisions with remarks",
  },
];

const STATUS_STYLES: Record<InvitationStatus, { pill: string; dot: string }> = {
  Pending: { pill: "bg-warning/10 text-warning", dot: "bg-warning" },
  Accepted: { pill: "bg-success/10 text-success", dot: "bg-success" },
  Expired: { pill: "bg-panel-muted text-muted", dot: "bg-muted" },
  Revoked: { pill: "bg-danger/10 text-danger", dot: "bg-danger" },
};

function inviteStatus(invitation: Invitation): InvitationStatus {
  if (invitation.accepted_at) return "Accepted";
  if (invitation.revoked_at) return "Revoked";
  if (Date.parse(invitation.expires_at) <= Date.now()) return "Expired";
  return "Pending";
}

function roleLabel(role: string) {
  return ROLE_LABELS[(role === "ADMIN" ? "SUPER_ADMIN" : role) as UserRole] ?? role;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function InvitationManager({
  invitations, loadError = false,
}: Readonly<{ invitations: Invitation[]; loadError?: boolean }>) {
  const [isWorking, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const { control: searchControl } = useForm<RoleSearchValues>({ resolver: yupResolver(roleSearchSchema), defaultValues: { search: "" } });
  const search = useWatch({ control: searchControl, name: "search" }) ?? "";
  const [page, setPage] = useState(1);
  const [linkDetails, setLinkDetails] = useState<{email: string; role: string; expiresAt: string} | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("All");
  const [messageApi, contextHolder] = message.useMessage();
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<InvitationValues>({
    resolver: yupResolver(invitationSchema),
    defaultValues: { email: "", role: "HR" },
  });

  const counts = invitations.reduce<Record<InvitationStatus, number>>(
    (totals, invitation) => {
      totals[inviteStatus(invitation)] += 1;
      return totals;
    },
    { Pending: 0, Accepted: 0, Expired: 0, Revoked: 0 },
  );
  const historyFilters: { key: HistoryFilter; count: number }[] = [
    { key: "All", count: invitations.length },
    { key: "Pending", count: counts.Pending },
    { key: "Accepted", count: counts.Accepted },
    { key: "Expired", count: counts.Expired },
    ...(counts.Revoked > 0
      ? [{ key: "Revoked" as const, count: counts.Revoked }]
      : []),
  ];
  const visibleInvitations = invitations.filter(
    (invitation) =>
      (historyFilter === "All" || inviteStatus(invitation) === historyFilter) && (invitation.email + " " + roleLabel(invitation.role)).toLowerCase().includes(search.trim().toLowerCase()),
  );

  const currentPage = Math.min(page, Math.max(1, Math.ceil(visibleInvitations.length / 10)));
  const pageInvitations = visibleInvitations.slice((currentPage - 1) * 10, currentPage * 10);

  function showResult(result: Awaited<ReturnType<typeof createInvitation>>, recipient: {email: string; role: string}) {
    if (!result.success) {
      setError(result.message);
      setInviteUrl(null);
      return;
    }
    setError(null);
    setLinkDetails({...recipient, expiresAt: result.expiresAt});
    messageApi.success(
      `Invitation link expires ${formatDate(result.expiresAt)}.`,
    );
    setInviteUrl(`${window.location.origin}${result.invitePath}`);
  }

  const onCreate = handleSubmit(async (values) => {
    setError(null);
    const result = await createInvitation(values);
    showResult(result, values);
    if (result.success) reset({ email: "", role: "HR" });
  });

  function runRowAction(
    action: (id: string) => Promise<RowActionResult>,
    invitation: Invitation,
  ) {
    startTransition(async () => {
      setError(null);
      setInviteUrl(null);
      const result = await action(invitation.id);
      if (result.success && "invitePath" in result) showResult(result, invitation);
      else if (result.success) messageApi.success(result.message);
      else setError(result.message);
    });
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      messageApi.success("Invitation link copied.");
    } catch {
      messageApi.error("Copy was unavailable. Select and copy the link below.");
    }
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)]">
      {contextHolder}
      <SurfaceCard as="section" className="min-w-0 p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Create invitation</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Each link works once and expires after seven days.
        </p>

        <form className="mt-5" onSubmit={onCreate}>
          <FormInput
            autoComplete="email"
            control={control}
            label="Staff email"
            name="email"
            className="rounded-sm!"
            required
            type="email"
          />
          <div className="mt-5">
            <FormRadio
              control={control}
              label="Role"
              layout="cards"
              name="role"
              className="w-full [&_.ant-radio-wrapper]:justify-start! [&_.ant-radio-wrapper]:px-4! [&_.ant-radio-wrapper]:py-2!  [&_.ant-radio-wrapper]:gap-2!"
              options={INVITATION_ROLES.map((role) => ({
                value: role.value,
                label: (
                  <span className="flex flex-col gap-0.5 py-0.5">
                    <span className="text-sm font-semibold text-ink text-start">
                      {role.title}
                    </span>
                    <span className="text-xs leading-5 text-muted text-start">
                      {role.description}
                    </span>
                  </span>
                ),
              }))}
              required
            />
          </div>
          <Button
            block
            className="mt-5"
            type="submit"
            loading={isSubmitting || isWorking}
            variant="filled"
          >
            Create one-time link
          </Button>
        </form>

        {error && (
          <Alert
            className="mt-4! rounded-sm!"
            message={error}
            showIcon
            type="error"
          />
        )}
        {inviteUrl && (
          <div className="mt-4 rounded-sm border border-primary/15 bg-primary-light/50 p-3">
            {linkDetails && <div className="mb-3 space-y-1 text-sm text-ink"><p className="break-all font-semibold">{linkDetails.email}</p><p>{roleLabel(linkDetails.role)} | Expires {formatDate(linkDetails.expiresAt)} (Philippine time)</p><p className="text-muted">Copy and share this link before leaving this page. No email is sent automatically.</p></div>}
            <p className="break-all text-xs leading-5 text-ink">{inviteUrl}</p>
            <Button className="mt-3" onClick={copyInvite} variant="bordered">
              Copy link
            </Button>
          </div>
        )}
      </SurfaceCard>

      <SurfaceCard as="section" className="min-w-0 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Invitation history
            </h2>
            <p className="mt-1 text-sm text-muted">
              Staff invitation links and their current status
            </p>
          </div>
          <FilterTabs
            ariaLabel="Filter invitation history"
            mode="buttons"
            onChange={(value) => { setHistoryFilter(value); setPage(1); }}
            options={historyFilters.map((filter) => ({
              key: filter.key,
              value: filter.key,
              label: filter.key,
              count: filter.count,
            }))}
            value={historyFilter}
          />
        </div>

        <div className="mt-4"><FormInput control={searchControl} name="search" label="Search invitation history" type="search" placeholder="Recipient email or role" onValueChange={() => setPage(1)} /><p className="mt-2 text-xs text-muted">All dates use Philippine time (UTC+8).</p></div>
        {loadError ? <div className="mt-4"><EmptyState title="Invitations could not be loaded" description="Try loading the history again." /><Button variant="bordered" onClick={() => window.location.reload()}>Retry</Button></div> : visibleInvitations.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              compact
              description={
                invitations.length === 0
                  ? "Staff invitations will appear here once you create a link."
                  : `No invitations match this search and status filter.`
              }
              title={
                invitations.length === 0 ? "No invitations yet" : "No results"
              }
            />
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line-subtle overflow-hidden rounded-sm border border-line-subtle">
            {pageInvitations.map((invitation) => {
              const status = inviteStatus(invitation);
              const canManage = status === "Pending" || status === "Expired";
              const statusStyle = STATUS_STYLES[status];

              return (
                <li
                  className="flex min-w-0 flex-col gap-3 bg-panel px-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                  key={invitation.id}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-light text-sm font-bold text-primary">
                      {invitation.email.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="break-all text-sm font-semibold text-ink">
                        {invitation.email}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-muted">
                        {roleLabel(invitation.role)} | Created {formatDate(invitation.created_at)}
                      </p><p className="mt-1 text-xs text-muted">
                        {status === "Accepted" ? "Accepted " : status === "Revoked" ? "Revoked " : status === "Expired" ? "Expired " : "Expires "}
                        {formatDate(invitation.accepted_at ?? invitation.revoked_at ?? invitation.expires_at)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-[52px] sm:pl-0">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle.pill}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${statusStyle.dot}`}
                      />
                      {status}
                    </span>
                    {canManage && (
                      <>
                        <Popconfirm title="Generate a new link?" description="The previous link will stop working. Copy and share the new link; no email will be sent." okText="Generate new link" onConfirm={() => runRowAction(resendInvitation, invitation)}><Button disabled={isWorking} variant="bordered">Generate new link</Button></Popconfirm>
                        {status === "Pending" && (
                          <Popconfirm title={"Revoke invitation for " + invitation.email + "?"} description="This invitation link will stop working." okText="Revoke invitation" okButtonProps={{danger: true}} onConfirm={() => runRowAction(revokeInvitation, invitation)}><Button disabled={isWorking} variant="danger">Revoke</Button></Popconfirm>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {!loadError && visibleInvitations.length > 10 && <Pagination className="mt-4" current={currentPage} pageSize={10} total={visibleInvitations.length} showSizeChanger={false} onChange={setPage} />}
      </SurfaceCard>
    </div>
  );
}
