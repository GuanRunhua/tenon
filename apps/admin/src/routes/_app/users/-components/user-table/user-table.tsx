import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { Badge } from "#/components/ui/badge.tsx";
import { DataTable } from "#/routes/_app/-components/data-table/data-table.tsx";
import type { DATA_TABLE_FEATURES } from "#/routes/_app/-components/data-table/data-table.tsx";
import { userListDefinition } from "@tenon/contracts";
import type { User, offsetPaginationSchema } from "@tenon/contracts";

const COLUMN_HELPER = createColumnHelper<typeof DATA_TABLE_FEATURES, User>();
type UserTableProps = {
  items: User[];
  pagination: z.output<typeof offsetPaginationSchema>;
  sort: string | undefined;
  onSortChange: (sort: string | undefined) => void;
  isFetching: boolean;
  empty: ReactNode;
};
// Only public user fields reach the read-only table, with dates formatted in the active language.
export function UserTable({
  items,
  pagination,
  sort,
  onSortChange,
  isFetching,
  empty,
}: UserTableProps) {
  const { t, i18n } = useTranslation(["user", "common"]);
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        COLUMN_HELPER.accessor("name", {
          header: t("fields.name"),
          cell: ({ row, getValue }) => (
            <div className="flex items-center gap-2">
              <span className="font-medium">{getValue()}</span>
              {row.original.isSuperAdmin && (
                <Badge variant="outline">{t("labels.superAdmin")}</Badge>
              )}
            </div>
          ),
        }),
        COLUMN_HELPER.accessor("email", {
          header: t("fields.email"),
          cell: (info) => <span className="text-muted-foreground">{info.getValue()}</span>,
        }),
        COLUMN_HELPER.accessor("status", {
          header: t("fields.status"),
          cell: (info) => (
            <Badge
              variant={
                info.getValue() === "active"
                  ? "secondary"
                  : info.getValue() === "deleted"
                    ? "outline"
                    : "secondary"
              }
            >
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
      ]),
    [t, i18n.language],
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
    />
  );
}
