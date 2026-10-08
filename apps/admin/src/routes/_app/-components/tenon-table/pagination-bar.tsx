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
import type { offsetPaginationSchema, ListPageSize } from "@tenon/contracts";

type PaginationBarProps = {
  pagination: z.output<typeof offsetPaginationSchema>;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: ListPageSize) => void;
  disabled?: boolean;
};
// Navigation reflects the effective server page, including zero-result and corrected-page boundaries.
export function PaginationBar({
  pagination,
  onPageChange,
  onPageSizeChange,
  disabled = false,
}: PaginationBarProps) {
  const { t, i18n } = useTranslation(["common"]);
  const { page, pageSize, total, pageCount, hasNextPage, hasPreviousPage } = pagination;
  const items = PAGE_SIZE_OPTIONS.map((value) => ({ value: String(value), label: String(value) }));
  const actions = [
    { key: "first", icon: RiSkipBackLine, page: 1, canMove: hasPreviousPage },
    { key: "previous", icon: RiArrowLeftSLine, page: page - 1, canMove: hasPreviousPage },
    { key: "next", icon: RiArrowRightSLine, page: page + 1, canMove: hasNextPage },
    { key: "last", icon: RiSkipForwardLine, page: pageCount, canMove: hasNextPage },
  ] as const;
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-t px-4 py-3 text-sm">
      <p className="text-muted-foreground">
        {t("lists.total", { total: new Intl.NumberFormat(i18n.language).format(total) })}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span>{t("lists.perPage")}</span>
          <Select
            items={items}
            value={String(pageSize)}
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
              className="h-10 min-w-20 pointer-coarse:h-11"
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
        <p className="tabular-nums">{t("lists.page", { page, pages: Math.max(1, pageCount) })}</p>
        <nav
          className="flex items-center gap-1"
          aria-label={t("lists.page", { page, pages: Math.max(1, pageCount) })}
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
              onClick={() => onPageChange(action.page)}
            >
              <action.icon aria-hidden="true" />
            </Button>
          ))}
        </nav>
      </div>
    </div>
  );
}
