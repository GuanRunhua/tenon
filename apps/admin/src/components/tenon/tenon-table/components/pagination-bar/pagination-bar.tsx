import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiSkipBackLine,
  RiSkipForwardLine,
} from "@remixicon/react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { Button } from "#/components/ui/button.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { PAGE_SIZE_OPTIONS } from "@tenon/contracts";
import type {
  cursorPaginationSchema,
  offsetPaginationSchema,
  ListPageSize,
  ListPagination,
} from "@tenon/contracts";

type PaginationBarProps = {
  mode: ListPagination;
  pagination: z.output<typeof offsetPaginationSchema> | z.output<typeof cursorPaginationSchema>;
  onPageChange: (page: number) => void;
  onCursorChange: (anchor: { after?: string; before?: string }) => void;
  onFirstPage: () => void;
  hasPosition: boolean;
  onPageSizeChange: (size: ListPageSize) => void;
  disabled?: boolean;
};

// The selected controller mode determines controls; empty cursor pages recover without invented tokens.
export function PaginationBar({
  mode,
  pagination,
  onPageChange,
  onCursorChange,
  onFirstPage,
  hasPosition,
  onPageSizeChange,
  disabled = false,
}: PaginationBarProps) {
  const { t, i18n } = useTranslation(["common"]);
  const items = PAGE_SIZE_OPTIONS.map((value) => ({ value: String(value), label: String(value) }));
  const offset = mode === "offset" && "page" in pagination ? pagination : undefined;
  const cursor = mode === "cursor" && "startCursor" in pagination ? pagination : undefined;
  if (!offset && !cursor) {
    throw new Error("Pagination response does not match the selected controller mode");
  }
  const actions = offset
    ? ([
        {
          key: "first",
          icon: RiSkipBackLine,
          canMove: offset.hasPreviousPage,
          move: () => onPageChange(1),
        },
        {
          key: "previous",
          icon: RiArrowLeftSLine,
          canMove: offset.hasPreviousPage,
          move: () => onPageChange(offset.page - 1),
        },
        {
          key: "next",
          icon: RiArrowRightSLine,
          canMove: offset.hasNextPage,
          move: () => onPageChange(offset.page + 1),
        },
        {
          key: "last",
          icon: RiSkipForwardLine,
          canMove: offset.hasNextPage,
          move: () => onPageChange(offset.pageCount),
        },
      ] as const)
    : ([
        { key: "first", icon: RiSkipBackLine, canMove: hasPosition, move: onFirstPage },
        {
          key: "previous",
          icon: RiArrowLeftSLine,
          canMove: Boolean(cursor?.hasPreviousPage && cursor.startCursor),
          move: () => {
            if (cursor?.startCursor) {
              onCursorChange({ before: cursor.startCursor });
            }
          },
        },
        {
          key: "next",
          icon: RiArrowRightSLine,
          canMove: Boolean(cursor?.hasNextPage && cursor.endCursor),
          move: () => {
            if (cursor?.endCursor) {
              onCursorChange({ after: cursor.endCursor });
            }
          },
        },
      ] as const);
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-t px-4 py-3 text-sm">
      {offset ? (
        <p className="text-muted-foreground">
          {t("lists.total", { total: new Intl.NumberFormat(i18n.language).format(offset.total) })}
        </p>
      ) : (
        <span />
      )}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span>{t("lists.perPage")}</span>
          <Select
            items={items}
            value={String(pagination.pageSize)}
            disabled={disabled}
            onValueChange={(value) => {
              const size = PAGE_SIZE_OPTIONS.find((option) => String(option) === value);
              if (size) {
                onPageSizeChange(size);
              }
            }}
          >
            <SelectTrigger
              type="button"
              className="min-w-20 data-[size=default]:h-10"
              aria-label={t("lists.perPage")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {offset && (
          <p className="tabular-nums">
            {t("lists.page", { page: offset.page, pages: Math.max(1, offset.pageCount) })}
          </p>
        )}
        <nav
          className="flex items-center gap-1"
          aria-label={
            offset
              ? t("lists.page", { page: offset.page, pages: Math.max(1, offset.pageCount) })
              : t("lists.cursorNavigation")
          }
        >
          {actions.map((action) => (
            <Button
              key={action.key}
              type="button"
              variant="outline"
              size="icon"
              className="size-10 pointer-coarse:size-11"
              aria-label={t(`lists.${action.key}`)}
              disabled={disabled || !action.canMove}
              onClick={action.move}
            >
              <action.icon aria-hidden />
            </Button>
          ))}
        </nav>
      </div>
    </div>
  );
}
