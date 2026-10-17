import { RiGroupLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { SearchHighlight } from "#/routes/_app/-components/search-highlight/search-highlight.tsx";
import {
  TenonTable,
  createTableColumns,
} from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import { USER_STATUS_OPTIONS } from "#/routes/_app/users/-constants/user-status.constants.ts";
import { hasAnyUserOperation } from "#/routes/_app/users/-utils/user-menu-items.util.ts";
import type { UserMenuOperation } from "#/routes/_app/users/-utils/user-menu-items.util.ts";
import { userSearchConfig } from "@tenon/contracts";
import type { User, ListPagination } from "@tenon/contracts";

import { UserRowActions } from "./user-row-actions.tsx";

const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, User>();
type UserTableProps<Pagination extends ListPagination> = {
  table: TenonTableProps<typeof userSearchConfig, Pagination>["table"];
  query: TenonTableProps<typeof userSearchConfig, Pagination>["query"];
  onAction: (operation: UserMenuOperation, user: User) => void;
  actions?: TenonTableProps<typeof userSearchConfig, Pagination>["actions"];
};
// Only public user fields reach the read-only table, with dates formatted in the active language.
export function UserTable<Pagination extends ListPagination = "offset">({
  table,
  query,
  onAction,
  actions,
}: UserTableProps<Pagination>) {
  const handleAction = useStableRowActionCallback(onAction);
  const { me, ability } = getRouteApi("/_app").useRouteContext();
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
                  <SearchHighlight text={getValue()} />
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
                <SearchHighlight text={info.getValue()} />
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
      query={query}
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
