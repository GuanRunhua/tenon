import { RiArrowDownLine, RiArrowUpDownLine, RiArrowUpLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_TOOLBAR_ICON_CLASSES,
} from "../../constants/tenon-table.constants.ts";

type Direction = "ascending" | "descending";
type SortMenuProps = {
  fields: readonly { id: string; label: string }[];
  sort: string | undefined;
  defaultSort: string;
  onSortChange: (sort: string | undefined) => void;
  // A phone toolbar names the sort in an outline button instead of an icon.
  isPhone?: boolean;
};

// Cards have no header to sort by, so the toolbar chooses the field and the direction separately.
export function SortMenu({
  fields,
  sort,
  defaultSort,
  onSortChange,
  isPhone = false,
}: SortMenuProps) {
  const { t } = useTranslation(["common"]);
  const effectiveSort = sort ?? defaultSort;
  const field = effectiveSort.replace(/^-/, "");
  const direction: Direction = effectiveSort.startsWith("-") ? "descending" : "ascending";
  const currentLabel = fields.find(({ id }) => id === field)?.label ?? field;
  const label = t("table.sort.current", {
    field: currentLabel,
    direction: t(`table.sort.${direction}`),
  });
  const DirectionIcon = direction === "descending" ? RiArrowDownLine : RiArrowUpLine;
  // The default order has no URL parameter.
  function change(nextField: string, nextDirection: Direction) {
    const next = `${nextDirection === "descending" ? "-" : ""}${nextField}`;
    onSortChange(next === defaultSort ? undefined : next);
  }
  return (
    <Tooltip>
      <DropdownMenu>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                isPhone ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 min-w-0 shrink"
                    aria-label={label}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className={`${TABLE_TOOLBAR_ICON_CLASSES} focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50`}
                    aria-label={label}
                  />
                )
              }
            />
          }
        >
          {isPhone ? (
            <>
              <span className="truncate">{currentLabel}</span>
              <DirectionIcon aria-hidden="true" data-icon="inline-end" />
            </>
          ) : (
            <RiArrowUpDownLine
              aria-hidden="true"
              className={cn(TABLE_ICON_FEEDBACK_CLASSES, "group-aria-expanded/button:text-primary")}
            />
          )}
        </TooltipTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-48">
          <DropdownMenuRadioGroup
            value={field}
            onValueChange={(value: string) => change(value, direction)}
          >
            <DropdownMenuLabel>{t("table.sort.by")}</DropdownMenuLabel>
            {fields.map(({ id, label: fieldLabel }) => (
              <DropdownMenuRadioItem key={id} value={id} closeOnClick={false}>
                {fieldLabel}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup
            value={direction}
            onValueChange={(value: Direction) => change(field, value)}
          >
            <DropdownMenuLabel>{t("table.sort.direction")}</DropdownMenuLabel>
            {(["ascending", "descending"] as const).map((value) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick={false}>
                {t(`table.sort.${value}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
