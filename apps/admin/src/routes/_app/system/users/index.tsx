import { RiUserLine, RiUserAddLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";

import { Can } from "#/components/layout/can/can.tsx";
import { CAN_MODE } from "#/components/layout/can/constants/can-mode.constants.ts";
import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { Button } from "#/components/ui/button.tsx";
import { useEnableUser } from "#/lib/apis/user/enable-user.api.ts";
import { useRestoreUser } from "#/lib/apis/user/restore-user.api.ts";
import { useUndoDeleteUser } from "#/lib/apis/user/undo-delete-user.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { userTableConfig } from "#/routes/_app/-instances/user-table-config.instance.ts";
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import { AuditHistorySheet } from "#/routes/_app/system/-components/audit-history-sheet/audit-history-sheet.tsx";
import type { User } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";
import { USER_POLICIES } from "@tenon/contracts/policies";
import { USER_STATUS } from "@tenon/contracts/schemas";

import { AssignUserRolesDialog } from "./-components/assign-user-roles-dialog/assign-user-roles-dialog.tsx";
import { CreateUserDialog } from "./-components/create-user-dialog/create-user-dialog.tsx";
import { DeleteUserDialog } from "./-components/delete-user-dialog/delete-user-dialog.tsx";
import { DisableUserDialog } from "./-components/disable-user-dialog/disable-user-dialog.tsx";
import { RenameUserDialog } from "./-components/rename-user-dialog/rename-user-dialog.tsx";
import { ResetUserPasswordDialog } from "./-components/reset-user-password-dialog/reset-user-password-dialog.tsx";
import { RevokeUserSessionsDialog } from "./-components/revoke-user-sessions-dialog/revoke-user-sessions-dialog.tsx";
import { SendUserWelcomeEmailDialog } from "./-components/send-user-welcome-email-dialog/send-user-welcome-email-dialog.tsx";
import { UserTable } from "./-components/user-table/user-table.tsx";
import type { UserMenuOperation } from "./-utils/user-menu-items.util.ts";

const openCreateUserDialog = createDialogOpener(CreateUserDialog);
const openResetUserPasswordDialog = createDialogOpener(ResetUserPasswordDialog);
const openRenameUserDialog = createDialogOpener(RenameUserDialog);
const openAssignUserRolesDialog = createDialogOpener(AssignUserRolesDialog);

export const Route = createFileRoute("/_app/system/users/")({
  validateSearch: userTableConfig.searchSchema,
  beforeLoad: ({ context }) => requirePermission(context, PERMISSION.USER.READ),
  staticData: {
    title: "navigation.users",
    ns: ["user", "role", "audit-log"],
    nav: { icon: RiUserLine, group: "system", order: 0, permission: PERMISSION.USER.READ },
  },
  component: UsersPage,
});

// The route supplies domain actions and copy while the table controllers own list/write presentation.
function UsersPage() {
  const { t } = useTranslation(["user", "common"]);
  const enable = useEnableUser();
  const restore = useRestoreUser();
  const undoDelete = useUndoDeleteUser();
  const table = useTableSearch(userTableConfig);
  const actions = useTableActions({ query: table.query });
  // Permission-filtered menu items select the corresponding dialog, immediate mutation or drawer.
  function selectAction(operation: UserMenuOperation, user: User) {
    switch (operation) {
      case "update":
        void actions.openWith(openRenameUserDialog, { user });
        break;
      case "resetPassword":
        void actions.openWith(openResetUserPasswordDialog, { user });
        break;
      case "setRoles":
        void actions.openWith(openAssignUserRolesDialog, { user });
        break;
      case "sendWelcomeEmail":
        void actions.open(SendUserWelcomeEmailDialog, { user });
        break;
      case "revokeSessions":
        void actions.open(RevokeUserSessionsDialog, { user });
        break;
      case "disable":
        void actions.open(DisableUserDialog, { user });
        break;
      case "delete":
        void actions.open(DeleteUserDialog, { user, undoDelete: undoDelete.mutateAsync });
        break;
      case "enable":
        void actions.run(
          user.id,
          (idempotencyKey) => enable.mutateAsync({ userId: user.id }, idempotencyKey),
          {
            success: <Trans ns="user" i18nKey="feedback.enable" values={{ name: user.name }} />,
          },
        );
        break;
      case "restore":
        void actions.run(
          user.id,
          (idempotencyKey) => restore.mutateAsync({ userId: user.id }, idempotencyKey),
          {
            success: <Trans ns="user" i18nKey="feedback.restore" values={{ name: user.name }} />,
          },
        );
        break;
      case "auditHistory":
        void actions.open(AuditHistorySheet, {
          target: { type: "user", id: user.id, name: user.name, email: user.email },
        });
        break;
    }
  }
  // Deleted-email recovery changes only list-owned search and waits for that row's successful read.
  function viewDeleted(email: string, userId: string) {
    actions.onAcknowledged({ rowId: userId, flashWhenVisible: true });
    void table.replaceSearch({ status: USER_STATUS.DELETED, q: email });
  }
  return (
    <PageContainer
      header={{
        title: t("page.title"),
        description: t("page.description"),
        actions: (
          <Can
            authorization={USER_POLICIES.create.authorization}
            condition={isDemoMode()}
            mode={CAN_MODE.OR}
          >
            <Button
              id="user-create"
              type="button"
              className="h-10"
              onClick={() => {
                void actions.openWith(openCreateUserDialog, { onViewDeleted: viewDeleted });
              }}
            >
              <RiUserAddLine aria-hidden="true" />
              {t("actions.create")}
            </Button>
          </Can>
        ),
      }}
      content={{ fill: true }}
    >
      <UserTable table={table} actions={actions} onAction={selectAction} />
    </PageContainer>
  );
}
