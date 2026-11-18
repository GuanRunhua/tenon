import { RiShieldUserLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable, createTableColumns } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import type { roleTableConfig } from "#/routes/_app/-instances/role-table-config.instance.ts";
import { hasAnyRoleOperation } from "#/routes/_app/system/roles/-utils/role-menu-items.util.ts";
import type { RoleOperation } from "#/routes/_app/system/roles/-utils/role-menu-items.util.ts";
import { roleSearchConfig } from "@tenon/contracts";
import type { Role } from "@tenon/contracts";

import { RoleRowActions } from "./role-row-actions.tsx";

// A module-level route API is the same hook on every render, which React Compiler requires.
const APP_ROUTE = getRouteApi("/_app");
const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Role>();
type RoleTableProps = {
  table: TableSearchController<typeof roleTableConfig>;
  actions: TenonTableProps<typeof roleSearchConfig>["actions"];
  onAction: (operation: RoleOperation, role: Role) => void;
};
// Counts and localized names stay presentation of the declared role row, without virtual query fields.
export function RoleTable({ table, actions, onAction }: RoleTableProps) {
  const localize = useLocalizedText();
  const { t } = useTranslation(["role", "common"]);
  const me = APP_ROUTE.useRouteContext({ select: (context) => context.me });
  const ability = APP_ROUTE.useRouteContext({ select: (context) => context.ability });
  const handleAction = useStableRowActionCallback(onAction);
  const hasActions = hasAnyRoleOperation({ ability, isSuperAdmin: me.isSuperAdmin });
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        ...createTableColumns(roleSearchConfig, {
          key: { header: t("fields.key"), enableHiding: false },
          name: {
            header: t("fields.name"),
            meta: { card: "title" },
            cell: ({ row }) => {
              const name = localize(row.original.name);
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
                size: 52,
                minSize: 52,
                maxSize: 52,
                enableHiding: false,
                enableResizing: false,
                meta: { label: t("fields.actions"), defaultPin: "end", align: "end" },
                cell: ({ row }) => <RoleRowActions role={row.original} onAction={handleAction} />,
              }),
            ]
          : []),
      ]),
    [t, localize, hasActions, handleAction],
  );
  return (
    <TenonTable
      table={table}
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
