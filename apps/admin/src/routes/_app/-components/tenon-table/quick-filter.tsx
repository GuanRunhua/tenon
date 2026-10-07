import { RiFilterFill, RiFilterLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

import type { EnumOptions, FilterLabel, FilterValue } from "./types/tenon-table.types.ts";
import { getQuickFilterValues } from "./utils/quick-filter-values.util.ts";

type QuickFilterProps = {
  isColumnFilter?: boolean;
  schema: z.core.$ZodType;
  label: string;
  descriptor?: FilterLabel<FilterValue>;
  enumOptions?: EnumOptions<string>;
  value: unknown;
  onChange: (value: FilterValue | undefined) => void;
  labelValue: (value: FilterValue) => string;
};
// Indexed DOM values distinguish clearing from actual empty strings, false, zero and the word all.
export function QuickFilter({
  isColumnFilter = false,
  schema,
  label,
  descriptor,
  enumOptions,
  value,
  onChange,
  labelValue,
}: QuickFilterProps) {
  const { t } = useTranslation(["common"]);
  const detail = typeof descriptor === "object" ? descriptor : undefined;
  const values = getQuickFilterValues(schema, detail?.options, enumOptions);
  const items = [
    { value: "", label: detail?.allLabel ?? t("lists.all", { field: label }) },
    ...values.map((option, index) => ({ value: String(index), label: labelValue(option) })),
  ];
  const index = values.findIndex((option) => Object.is(option, value));
  if (isColumnFilter) {
    const selected = values[index];
    const title = t("lists.filterColumn", { field: label });
    const description = selected === undefined ? title : `${title}: ${labelValue(selected)}`;
    const Icon = selected === undefined ? RiFilterLine : RiFilterFill;
    return (
      <Tooltip>
        <DropdownMenu>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    className="size-10 shrink-0 p-0 pointer-coarse:size-11"
                    aria-label={description}
                  />
                }
              />
            }
          >
            <Icon aria-hidden="true" />
          </TooltipTrigger>
          <DropdownMenuContent align="end" className="w-auto max-w-[calc(100vw-2rem)] min-w-44">
            <DropdownMenuRadioGroup
              aria-label={label}
              value={index === -1 ? "" : String(index)}
              onValueChange={(selectedValue) =>
                onChange(selectedValue === "" ? undefined : values[Number(selectedValue)])
              }
            >
              {items.map((item) => (
                <DropdownMenuRadioItem
                  key={item.value}
                  value={item.value}
                  closeOnClick
                  className="min-h-10 pointer-coarse:min-h-11"
                >
                  {item.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <TooltipContent>{description}</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <Select
      items={items}
      value={index === -1 ? "" : String(index)}
      onValueChange={(selected) =>
        onChange(selected === "" || selected === null ? undefined : values[Number(selected)])
      }
    >
      <SelectTrigger type="button" className="h-10 min-w-40 pointer-coarse:h-11" aria-label={label}>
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
  );
}
