import { RiTimeLine, RiUserForbidLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { Badge } from "#/components/ui/badge.tsx";
import { DataTable } from "#/routes/_app/-components/data-table/data-table.tsx";
import type { DATA_TABLE_FEATURES } from "#/routes/_app/-components/data-table/data-table.tsx";
import { UserActionsMenu } from "#/routes/_app/users/-components/user-actions-menu/user-actions-menu.tsx";
import { userListDefinition } from "@tenon/contracts";
import type { User, UserOperation, offsetPaginationSchema } from "@tenon/contracts";

const COLUMN_HELPER = createColumnHelper<typeof DATA_TABLE_FEATURES, User>();
type UserTableProps = {
  items: User[];
  pagination: z.output<typeof offsetPaginationSchema>;
  sort: string | undefined;
  onSortChange: (sort: string | undefined) => void;
  isFetching: boolean;
  empty: ReactNode;
  flashId?: string;
  busyId?: string;
  isWriteBlocked: boolean;
  onAction: (operation: UserOperation, user: User) => void;
  tableRef: Ref<HTMLDivElement>;
};
// Only public user fields reach the read-only table, with dates formatted in the active language.
export function UserTable({
  items,
  pagination,
  sort,
  onSortChange,
  isFetching,
  empty,
  flashId,
  busyId,
  isWriteBlocked,
  onAction,
  tableRef,
}: UserTableProps) {
  const onActionRef = useRef(onAction);
  useLayoutEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);
  // Stable cell callbacks keep row menus mounted while page feedback changes.
  const handleAction = useCallback((operation: UserOperation, user: User) => {
    onActionRef.current(operation, user);
  }, []);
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
          cell: (info) => (
            <span className="block max-w-75 truncate" title={info.getValue()}>
              {info.getValue()}
            </span>
          ),
        }),
        COLUMN_HELPER.accessor("status", {
          header: t("fields.status"),
          cell: (info) => (
            <Badge
              variant="secondary"
              className={
                info.getValue() === "disabled"
                  ? "rounded-[6px] bg-destructive/10 text-destructive dark:bg-destructive/20"
                  : "rounded-[6px]"
              }
            >
              {info.getValue() === "password-setup-required" && (
                <RiTimeLine aria-hidden="true" className="size-3" />
              )}
              {info.getValue() === "disabled" && (
                <RiUserForbidLine aria-hidden="true" className="size-3" />
              )}
              {t(`status.${info.getValue()}`)}
            </Badge>
          ),
        }),
        COLUMN_HELPER.accessor("createdAt", {
          header: t("fields.createdAt"),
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
                cell: ({ row }) => (
                  <UserActionsMenu
                    user={row.original}
                    isBusy={busyId === row.id}
                    disabled={isWriteBlocked}
                    onAction={handleAction}
                  />
                ),
              }),
            ]
          : []),
      ]),
    [t, i18n.language, me.id, hasActions, busyId, isWriteBlocked, handleAction],
  );
  return (
    <DataTable
      items={items}
      columns={columns}
      sortFields={userListDefinition.sort}
      sort={sort}
      defaultSort={userListDefinition.defaultSort}
      onSortChange={onSortChange}
      page={pagination.page}
      pageSize={pagination.pageSize}
      total={pagination.total}
      isFetching={isFetching}
      empty={empty}
      pinnedEndColumn={hasActions ? "actions" : undefined}
      rowClassName={(row) => (row.id === flashId ? "user-row-flash" : undefined)}
      tableRef={tableRef}
      label={t("page.title")}
    />
  );
}
