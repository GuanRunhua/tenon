import { RiGroupLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { TenonSearchHighlight } from "#/components/tenon/tenon-search-highlight/tenon-search-highlight.tsx";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable, createTableColumns } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import type { userTableConfig } from "#/routes/_app/-instances/user-table-config.instance.ts";
import { USER_STATUS_OPTIONS } from "#/routes/_app/system/users/-constants/user-status.constants.ts";
import { hasAnyUserOperation } from "#/routes/_app/system/users/-utils/user-menu-items.util.ts";
import type { UserMenuOperation } from "#/routes/_app/system/users/-utils/user-menu-items.util.ts";
import { userSearchConfig } from "@tenon/contracts";
import type { User } from "@tenon/contracts";

import { UserRowActions } from "./user-row-actions.tsx";

// A module-level route API is the same hook on every render, which React Compiler requires.
const APP_ROUTE = getRouteApi("/_app");

const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, User>();
type UserTableProps = {
  table: TableSearchController<typeof userTableConfig>;
  onAction: (operation: UserMenuOperation, user: User) => void;
  actions?: TenonTableProps<typeof userSearchConfig>["actions"];
};
// Only public user fields reach the read-only table, with dates formatted in the active language.
export function UserTable({ table, onAction, actions }: UserTableProps) {
  const handleAction = useStableRowActionCallback(onAction);
  const me = APP_ROUTE.useRouteContext({ select: (context) => context.me });
  const ability = APP_ROUTE.useRouteContext({ select: (context) => context.ability });
  const hasActions = hasAnyUserOperation({ ability, isSuperAdmin: me.isSuperAdmin });
  const localize = useLocalizedText();
  const { t } = useTranslation(["user", "common"]);
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        ...createTableColumns(userSearchConfig, {
          name: {
            header: t("fields.name"),
            size: 280,
            enableHiding: false,
            cell: ({ row, getValue }) => (
              <div className="flex max-w-80 items-center gap-2">
                <span className="truncate font-medium" title={getValue()}>
                  <TenonSearchHighlight text={getValue()} />
                </span>
                {row.original.id === me.id && (
                  <span className="shrink-0 text-muted-foreground">{t("labels.you")}</span>
                )}
                {row.original.isSuperAdmin && (
                  <Badge variant="outline" className="shrink-0 rounded-[min(6px,var(--radius))]">
                    {t("labels.superAdmin")}
                  </Badge>
                )}
              </div>
            ),
          },
          email: {
            header: t("fields.email"),
            size: 280,
            cell: (info) => (
              <span className="block max-w-75 truncate" title={info.getValue()}>
                <TenonSearchHighlight text={info.getValue()} />
              </span>
            ),
          },
          status: {
            header: t("fields.status"),
            size: 208,
            enumOptions: USER_STATUS_OPTIONS,
          },
          twoFactorEnabled: {
            header: t("fields.twoFactorEnabled"),
            size: 144,
            cell: ({ getValue }) => t(getValue() ? "twoFactor.enabled" : "twoFactor.off"),
          },
          createdAt: {
            header: t("fields.createdAt"),
          },
          lastSignInAt: {
            header: t("fields.lastSignInAt"),
            relative: true,
            meta: { empty: <span className="text-muted-foreground">{t("labels.never")}</span> },
          },
        }),
        COLUMN_HELPER.accessor("roles", {
          header: t("fields.roles"),
          size: 240,
          cell: ({ getValue }) => {
            const roles = getValue();
            return roles.length ? (
              <div className="flex flex-wrap gap-1">
                {roles.map((role) => (
                  <Badge
                    key={role.id}
                    variant="outline"
                    title={`${localize(role.name)} (${role.key})`}
                  >
                    {localize(role.name)}
                    <span className="sr-only"> ({role.key})</span>
                  </Badge>
                ))}
              </div>
            ) : (
              <span className="text-muted-foreground">{t("labels.noRoles")}</span>
            );
          },
        }),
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
                meta: { label: t("fields.actions"), defaultPin: "end" },
                cell: ({ row }) => <UserRowActions user={row.original} onAction={handleAction} />,
              }),
            ]
          : []),
      ]),
    [t, localize, me.id, hasActions, handleAction],
  );
  return (
    <TenonTable
      table={table}
      columns={columns}
      toolbar={{ search: { placeholder: t("labels.search") }, tools: { fullscreen: true } }}
      filterLabels={{
        status: { allLabel: t("status.all") },
        twoFactorEnabled: {
          options: [
            { value: true, label: t("twoFactor.enabled") },
            { value: false, label: t("twoFactor.off") },
          ],
        },
      }}
      empty={{ title: t("labels.noUsers"), icon: RiGroupLine }}
      settings={{ persistenceKey: "users" }}
      actions={actions}
      label={t("page.title")}
    />
  );
}
