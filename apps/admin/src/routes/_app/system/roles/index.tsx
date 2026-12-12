import { RiShieldUserLine, RiAddLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Can } from "#/components/layout/can/can.tsx";
import { CAN_MODE } from "#/components/layout/can/constants/can-mode.constants.ts";
import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { Button } from "#/components/ui/button.tsx";
import { useRestoreRole } from "#/lib/apis/role/restore-role.api.ts";
import { useUndoDeleteRole } from "#/lib/apis/role/undo-delete-role.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { roleTableConfig } from "#/routes/_app/-instances/role-table-config.instance.ts";
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import { AuditHistorySheet } from "#/routes/_app/system/-components/audit-history-sheet/audit-history-sheet.tsx";
import type { Role } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";
import { ROLE_POLICIES } from "@tenon/contracts/policies";

import { DeleteRoleDialog } from "./-components/delete-role-dialog/delete-role-dialog.tsx";
import { RoleFormDialog } from "./-components/role-form-dialog/role-form-dialog.tsx";
import { RoleMembersDialog } from "./-components/role-members-dialog/role-members-dialog.tsx";
import { RoleNameFeedback } from "./-components/role-name-feedback/role-name-feedback.tsx";
import { RoleTable } from "./-components/role-table/role-table.tsx";
import type { RoleOperation } from "./-utils/role-menu-items.util.ts";

const openRoleFormDialog = createDialogOpener(RoleFormDialog);

export const Route = createFileRoute("/_app/system/roles/")({
  validateSearch: roleTableConfig.searchSchema,
  beforeLoad: ({ context }) => requirePermission(context, PERMISSION.ROLE.READ),
  staticData: {
    title: "navigation.roles",
    ns: ["role", "user", "audit-log"],
    nav: { icon: RiShieldUserLine, group: "system", order: 1, permission: PERMISSION.ROLE.READ },
  },
  component: RolesPage,
});
// A single list owns URL state; every popup keeps its own local search and navigation.
function RolesPage() {
  const { t } = useTranslation(["role", "common"]);
  const table = useTableSearch(roleTableConfig);
  const actions = useTableActions({ query: table.query });
  const restore = useRestoreRole();
  const undoDelete = useUndoDeleteRole();
  function viewDeleted(keyword: string, roleId: string) {
    actions.onAcknowledged({ rowId: roleId, flashWhenVisible: true });
    void table.replaceSearch({ status: "deleted", q: keyword });
  }
  // The table owns the key and recovery for immediate role writes.
  function selectAction(operation: RoleOperation, role: Role) {
    switch (operation) {
      case "update":
        void actions.openWith(openRoleFormDialog, { role, onViewDeleted: viewDeleted });
        break;
      case "delete":
        void actions.open(DeleteRoleDialog, { role, undoDelete: undoDelete.mutateAsync });
        break;
      case "members":
        void actions.open(RoleMembersDialog, { role });
        break;
      case "restore":
        void actions.run(
          role.id,
          (idempotencyKey) => restore.mutateAsync({ roleId: role.id }, idempotencyKey),
          {
            success: <RoleNameFeedback kind="restore" name={role.name} />,
          },
        );
        break;
      case "auditHistory":
        void actions.open(AuditHistorySheet, {
          target: { type: "role", id: role.id, name: role.name, key: role.key },
        });
        break;
    }
  }
  return (
    <PageContainer
      header={{
        title: t("page.title"),
        description: t("page.description"),
        actions: (
          <Can
            authorization={ROLE_POLICIES.create.authorization}
            condition={isDemoMode()}
            mode={CAN_MODE.OR}
          >
            <Button
              className="h-10"
              type="button"
              onClick={() =>
                void actions.openWith(openRoleFormDialog, { onViewDeleted: viewDeleted })
              }
            >
              <RiAddLine aria-hidden="true" />
              {t("actions.create")}
            </Button>
          </Can>
        ),
      }}
      content={{ fill: true }}
    >
      <RoleTable table={table} actions={actions} onAction={selectAction} />
    </PageContainer>
  );
}
