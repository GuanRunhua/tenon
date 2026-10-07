import { RiGroupLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";
import { TenonTable } from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import { USER_STATUS_OPTIONS } from "#/routes/_app/users/-constants/user-status.constants.ts";
import type { User, UserOperation, userListDefinition } from "@tenon/contracts";

import { UserRowActions } from "./user-row-actions.tsx";

const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, User>();
type UserTableProps = {
  table: TenonTableProps<typeof userListDefinition>["table"];
  query: TenonTableProps<typeof userListDefinition>["query"];
  onAction: (operation: UserOperation, user: User) => void;
  actions?: TenonTableProps<typeof userListDefinition>["actions"];
};
// Only public user fields reach the read-only table, with dates formatted in the active language.
export function UserTable({ table, query, onAction, actions }: UserTableProps) {
  const handleAction = useStableRowActionCallback(onAction);
  const { me, ability } = getRouteApi("/_app").useRouteContext();
  const hasActions = ["update", "disable", "delete", "resetPassword"].some((action) =>
    ability.can(action, "user"),
  );
  const { t, i18n } = useTranslation(["user", "common"]);
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        COLUMN_HELPER.accessor("name", {
          header: t("fields.name"),
          size: 280,
          enableHiding: false,
          cell: ({ row, getValue }) => (
            <div className="flex max-w-80 items-center gap-2">
              <span className="truncate font-medium" title={getValue()}>
                {getValue()}
              </span>
              {row.original.id === me.id && (
                <span className="shrink-0 text-muted-foreground">{t("labels.you")}</span>
              )}
              {row.original.isSuperAdmin && (
                <Badge variant="outline" className="shrink-0 rounded-[6px]">
                  {t("labels.superAdmin")}
                </Badge>
              )}
            </div>
          ),
        }),
        COLUMN_HELPER.accessor("email", {
          header: t("fields.email"),
          size: 280,
          cell: (info) => (
            <span className="block max-w-75 truncate" title={info.getValue()}>
              {info.getValue()}
            </span>
          ),
        }),
        COLUMN_HELPER.accessor("status", {
          header: t("fields.status"),
          size: 208,
          meta: { valueType: { type: "enum", options: USER_STATUS_OPTIONS } },
          cell: (info) => {
            const status = USER_STATUS_OPTIONS[info.getValue()];
            const Icon = status.icon;
            return (
              <Badge
                variant="secondary"
                className={
                  info.getValue() === "disabled"
                    ? "rounded-[6px] bg-destructive/10 text-destructive dark:bg-destructive/20"
                    : "rounded-[6px]"
                }
              >
                {Icon && <Icon aria-hidden="true" className="size-3" />}
                {t(status.label)}
              </Badge>
            );
          },
        }),
        COLUMN_HELPER.accessor("createdAt", {
          header: t("fields.createdAt"),
          size: 192,
          cell: (info) => (
            <time dateTime={info.getValue()} className="text-muted-foreground tabular-nums">
              {new Intl.DateTimeFormat(i18n.language, {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(info.getValue()))}
            </time>
          ),
        }),
        ...(hasActions
          ? [
              COLUMN_HELPER.display({
                id: "actions",
                header: () => <span className="sr-only">{t("fields.actions")}</span>,
                size: 64,
                minSize: 64,
                maxSize: 64,
                enableHiding: false,
                enableResizing: false,
                meta: { label: t("fields.actions"), defaultPin: "end" },
                cell: ({ row }) => <UserRowActions user={row.original} onAction={handleAction} />,
              }),
            ]
          : []),
      ]),
    [t, i18n.language, me.id, hasActions, handleAction],
  );
  return (
    <TenonTable
      table={table}
      query={query}
      columns={columns}
      toolbar={{ search: { placeholder: t("labels.search") } }}
      filterLabels={{ status: { allLabel: t("status.all") } }}
      empty={{ title: t("labels.noUsers"), icon: RiGroupLine }}
      settings={{ persistenceKey: "users" }}
      actions={actions}
      label={t("page.title")}
    />
  );
}
