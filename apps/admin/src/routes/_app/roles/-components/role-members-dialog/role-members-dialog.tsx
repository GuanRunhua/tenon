import NiceModal from "@ebay/nice-modal-react";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "#/components/ui/dialog.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useGetUserList } from "#/lib/apis/user/get-user-list.api.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { useTableActions } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";
import { AddRoleMembersDialog } from "#/routes/_app/roles/-components/add-role-members-dialog/add-role-members-dialog.tsx";
import { RemoveRoleMemberDialog } from "#/routes/_app/roles/-components/remove-role-member-dialog/remove-role-member-dialog.tsx";
import type { Role } from "@tenon/contracts";
import { hasPermission, isAuthorized, PERMISSION } from "@tenon/contracts/permissions";
import { ROLE_POLICIES } from "@tenon/contracts/policies";
// The guarded adapter mounts private member reads only for accounts with user.read.
export const RoleMembersDialog = NiceModal.create(
  ({ role, ...dialog }: TableDialogProps<{ role: Role }>) => {
    const { ability } = getRouteApi("/_app").useRouteContext();
    return hasPermission(ability, PERMISSION.USER.READ) ? (
      <MemberList role={role} {...dialog} />
    ) : null;
  },
);
// Member search and ten-row offset paging stay inside the dialog without route URL changes.
function MemberList({ role, returnFocus }: TableDialogProps<{ role: Role }>) {
  const modal = NiceModal.useModal();
  const { resolve, resolveHide } = modal;
  const isMounted = useRef(false);
  const { me, ability } = getRouteApi("/_app").useRouteContext();
  const actor = { ability, isSuperAdmin: me.isSuperAdmin };
  const canAddMembers = isAuthorized(actor, ROLE_POLICIES.addMembers.authorization);
  const canRemoveMembers = isAuthorized(actor, ROLE_POLICIES.removeMember.authorization);
  const localize = useLocalizedText();
  const { t } = useTranslation(["role", "user", "common"]);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const query = useGetUserList({ roles: role.id, pageSize: 10, page, q: keyword || undefined });
  const actions = useTableActions({ query });
  const pagination = query.data?.pagination;
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      queueMicrotask(() => {
        if (!isMounted.current) {
          resolve();
          resolveHide();
        }
      });
    };
  }, [resolve, resolveHide]);
  // Native offset correction seeded this address before the response reached the dialog.
  if (
    query.isSuccess &&
    !query.isPlaceholderData &&
    !query.isFetching &&
    query.data &&
    query.data.pagination.page !== page
  ) {
    setPage(query.data.pagination.page);
  }
  function close() {
    modal.resolve();
    void modal.hide();
  }
  const name = localize(role.name);
  return (
    <Dialog
      open={modal.visible}
      onOpenChange={(open) => {
        if (!open) {
          close();
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open && isMounted.current) {
          modal.resolveHide();
          modal.remove();
        }
      }}
    >
      <DialogContent finalFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{t("role:dialog.membersTitle", { name })}</DialogTitle>
          <DialogDescription>{t("role:dialog.membersDescription")}</DialogDescription>
        </DialogHeader>
        <FormPresentation profile={{ layout: "inline" }} className="contents">
          <Input
            className="h-10 pointer-coarse:h-11"
            aria-label={t("role:labels.searchUsers")}
            placeholder={t("role:labels.searchUsers")}
            value={keyword}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(1);
            }}
          />
        </FormPresentation>
        {canAddMembers && (
          <Button
            className="h-10 pointer-coarse:h-11"
            type="button"
            onClick={() => void actions.open(AddRoleMembersDialog, { role })}
          >
            {t("role:actions.addMembers")}
          </Button>
        )}
        <FormMessage
          tone="error"
          error={query.error}
          message={query.error ? getErrorMessage(query.error, t, "read") : undefined}
        />
        {query.isError && (
          <Button
            className="h-10 pointer-coarse:h-11"
            type="button"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            {t("role:labels.retry")}
          </Button>
        )}
        <div
          ref={(element) => actions.registerTable(element)}
          tabIndex={-1}
          aria-label={t("role:dialog.membersTitle", { name })}
          className="max-h-72 overflow-auto rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-busy={query.isFetching}
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2 text-left">{t("user:fields.name")}</th>
                <th className="p-2 text-left">{t("user:fields.email")}</th>
                <th className="p-2 text-left">{t("user:fields.status")}</th>
                {canRemoveMembers && <th className="p-2 text-left">{t("user:fields.actions")}</th>}
              </tr>
            </thead>
            <tbody>
              {query.data?.items.map((user) => (
                <tr key={user.id} className="border-b last:border-0">
                  <td className="p-2">{user.name}</td>
                  <td className="max-w-40 truncate p-2" title={user.email}>
                    {user.email}
                  </td>
                  <td className="p-2">{t(`user:status.${user.status}`)}</td>
                  {canRemoveMembers && (
                    <td className="p-2">
                      <Button
                        className="h-10 pointer-coarse:h-11"
                        type="button"
                        size="sm"
                        variant="ghost"
                        data-row-action-id={user.id}
                        aria-label={t("role:confirm.removeTitle", { name: user.name })}
                        onClick={() => void actions.open(RemoveRoleMemberDialog, { role, user })}
                      >
                        {t("role:actions.removeMember")}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {query.isPending && <p className="p-3">{t("role:labels.loading")}</p>}
          {query.isSuccess && query.data.items.length === 0 && (
            <p className="p-3 text-muted-foreground">{t("role:labels.noMembers")}</p>
          )}
        </div>
        {pagination && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {t("role:labels.page", {
                page: pagination.page,
                pages: Math.max(1, pagination.pageCount),
              })}
            </span>
            <Button
              className="h-10 pointer-coarse:h-11"
              type="button"
              variant="outline"
              disabled={!pagination.hasPreviousPage}
              onClick={() => setPage(Math.max(1, page - 1))}
            >
              {t("role:labels.previous")}
            </Button>
            <Button
              className="h-10 pointer-coarse:h-11"
              type="button"
              variant="outline"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage(page + 1)}
            >
              {t("role:labels.next")}
            </Button>
          </div>
        )}
        <DialogFooter>
          <Button
            className="h-10 pointer-coarse:h-11"
            type="button"
            variant="outline"
            onClick={close}
          >
            {t("common:actions.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
