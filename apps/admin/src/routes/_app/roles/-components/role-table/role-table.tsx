import { RiShieldUserLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import {
  TenonTable,
  createTableColumns,
} from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import { hasAnyRoleOperation } from "#/routes/_app/roles/-utils/role-menu-items.util.ts";
import type { RoleOperation } from "#/routes/_app/roles/-utils/role-menu-items.util.ts";
import { roleSearchConfig } from "@tenon/contracts";
import type { Role } from "@tenon/contracts";

import { RoleRowActions } from "./role-row-actions.tsx";
const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Role>();
type RoleTableProps = {
  table: TenonTableProps<typeof roleSearchConfig>["table"];
  query: TenonTableProps<typeof roleSearchConfig>["query"];
  actions: TenonTableProps<typeof roleSearchConfig>["actions"];
  onAction: (operation: RoleOperation, role: Role) => void;
};
// Counts and localized names stay presentation of the declared role row, without virtual query fields.
export function RoleTable({ table, query, actions, onAction }: RoleTableProps) {
  const { t, i18n } = useTranslation(["role", "common"]);
  const { me, ability } = getRouteApi("/_app").useRouteContext();
  const handleAction = useStableRowActionCallback(onAction);
  const hasActions = hasAnyRoleOperation({ ability, isSuperAdmin: me.isSuperAdmin });
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        ...createTableColumns(roleSearchConfig, {
          key: { header: t("fields.key"), enableHiding: false },
          nameEn: {
            header: t("fields.name"),
            cell: ({ row }) => {
              const name =
                i18n.language === "zh-CN"
                  ? (row.original.nameZh ?? row.original.nameEn)
                  : row.original.nameEn;
              return (
                <span className="block truncate" title={name}>
                  {name}
                </span>
              );
            },
          },
          status: {
            header: t("fields.status"),
            enumOptions: {
              active: { label: "role:status.active" },
              deleted: { label: "role:status.deleted" },
            },
          },
          createdAt: { header: t("fields.createdAt") },
        }),
        COLUMN_HELPER.accessor("permissions", {
          header: t("fields.permissionCount"),
          cell: (info) => info.getValue().length,
          size: 120,
        }),
        COLUMN_HELPER.accessor("memberCount", { header: t("fields.memberCount"), size: 120 }),
        ...(hasActions
          ? [
              COLUMN_HELPER.display({
                id: "actions",
                header: t("fields.actions"),
                size: 96,
                minSize: 96,
                maxSize: 96,
                enableHiding: false,
                enableResizing: false,
                meta: { defaultPin: "end" },
                cell: ({ row }) => <RoleRowActions role={row.original} onAction={handleAction} />,
              }),
            ]
          : []),
      ]),
    [t, i18n.language, hasActions, handleAction],
  );
  return (
    <TenonTable
      table={table}
      query={query}
      columns={columns}
      actions={actions}
      label={t("page.title")}
      toolbar={{ search: { placeholder: t("labels.search") }, tools: { fullscreen: true } }}
      settings={{ persistenceKey: "roles" }}
      empty={{ title: t("labels.noRoles"), icon: RiShieldUserLine }}
      filterLabels={{ status: { allLabel: t("status.all") } }}
    />
  );
}
