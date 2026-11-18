import { RiFilterFill, RiFilterLine } from "@remixicon/react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { VALUE_TYPES, MAX_FILTER_RULES } from "@tenon/contracts";
import type { FilterField as FieldDefinition, SearchConfig } from "@tenon/contracts";

import { TABLE_ICON_FEEDBACK_CLASSES } from "../../constants/tenon-table.constants.ts";
import { useKeyboardTooltip } from "../../hooks/use-keyboard-tooltip.ts";
import type { NormalFilterValue } from "../../types/list-search.types.ts";
import { toNormalFilterTree } from "../../utils/normal-filter.util.ts";
import { useHeaderFilter } from "../data-table/components/data-table-header/hooks/use-header-filter.ts";
import { FilterField } from "../filter-field/filter-field.tsx";

type QuickFilterProps = {
  config: SearchConfig;
  name: string;
  field: FieldDefinition;
  label: string;
  value: NormalFilterValue | undefined;
  onChange: (value: NormalFilterValue | undefined) => boolean | Promise<boolean | "cancelled">;
  labelValue: (value: string | boolean) => string;
  groups?: readonly { label: string; values: readonly (string | boolean)[] }[];
  allLabel?: string;
  disabled?: boolean;
  appliedBuilder?: boolean;
  onOpenAdvanced: () => void;
};

// Enum toggles commit immediately; other field edits confirm one local draft before replacing values.
export function QuickFilter({
  config,
  name,
  field,
  label,
  value,
  onChange,
  labelValue,
  groups,
  allLabel,
  disabled = false,
  appliedBuilder = false,
  onOpenAdvanced,
}: QuickFilterProps) {
  const { t } = useTranslation(["common"]);
  const { tabIndex, keyHint } = useHeaderFilter();
  const { byKeyboard, onOpenChange } = useKeyboardTooltip();
  const [open, setOpen] = useState(false);
  const accepting = useRef(false);
  const [hasError, setHasError] = useState(false);
  // The owner validates the entire normal query before any immediate or confirmed commit.
  async function commit(next: NormalFilterValue | undefined) {
    const accepted = await onChange(next);
    setHasError(accepted === false);
    return accepted === true;
  }
  const generation = useRef(0);
  const [draft, setDraft] = useState(value);
  const [badNative, setBadNative] = useState(false);
  const [draftKey, setDraftKey] = useState(0);
  const active = value !== undefined;
  const title = t("lists.filterColumn", { field: label });
  let selection = "";
  if (appliedBuilder) {
    selection = t("lists.conditionBuilder");
  } else if (Array.isArray(value)) {
    selection = value
      .map((choice: unknown) => (typeof choice === "string" ? labelValue(choice) : String(choice)))
      .join(", ");
  } else if (typeof value === "string" || typeof value === "boolean") {
    selection = labelValue(value);
  } else if (typeof value === "number") {
    selection = String(value);
  } else if (value) {
    const from: unknown = Reflect.get(value, "from");
    const to: unknown = Reflect.get(value, "to");
    selection = `${typeof from === "string" ? from : t("lists.from")} → ${typeof to === "string" ? to : t("lists.to")}`;
  }
  const description = `${title}${selection ? `: ${selection}` : ""}${disabled ? `: ${t("lists.dirtyFilters")}` : ""}`;
  const Icon = active ? RiFilterFill : RiFilterLine;
  const buttonClasses = cn(
    "relative z-10 size-8 shrink-0 cursor-pointer p-0 text-foreground hover:text-foreground aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50",
    active &&
      "forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
  );
  const tooltip = (
    <TooltipContent>
      <span>
        {description}
        {byKeyboard && keyHint && <span className="block opacity-80">{keyHint}</span>}
      </span>
    </TooltipContent>
  );
  const button = (
    <Button
      type="button"
      variant="ghost"
      className={buttonClasses}
      aria-label={description}
      disabled={disabled}
      tabIndex={tabIndex}
      data-active={active || undefined}
    />
  );
  if (appliedBuilder) {
    return (
      <Tooltip onOpenChange={onOpenChange}>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              className={buttonClasses}
              aria-label={description}
              disabled={disabled}
              tabIndex={tabIndex}
              data-active={active || undefined}
              onClick={onOpenAdvanced}
            />
          }
        >
          <Icon aria-hidden className={cn(TABLE_ICON_FEEDBACK_CLASSES, active && "text-primary")} />
        </TooltipTrigger>
        {tooltip}
      </Tooltip>
    );
  }
  if (field.type === VALUE_TYPES.ENUM) {
    const selected = Array.isArray(value)
      ? value.filter((item: unknown): item is string => typeof item === "string")
      : [];
    return (
      <Tooltip onOpenChange={onOpenChange}>
        <DropdownMenu>
          <TooltipTrigger render={<DropdownMenuTrigger render={button} />}>
            <Icon
              aria-hidden
              className={cn(TABLE_ICON_FEEDBACK_CLASSES, active && "text-primary")}
            />
          </TooltipTrigger>
          <DropdownMenuContent align="end" className="w-auto max-w-[calc(100vw-2rem)] min-w-44">
            <DropdownMenuItem
              onClick={() => {
                void commit(undefined);
              }}
              className="min-h-10 pointer-coarse:min-h-11"
            >
              {allLabel ?? t("lists.all", { field: label })}
            </DropdownMenuItem>
            {(groups ?? [{ label: "", values: field.values }]).map((group) => (
              <DropdownMenuGroup key={group.label}>
                {group.label && <DropdownMenuLabel>{group.label}</DropdownMenuLabel>}
                {group.values
                  .filter(
                    (choice): choice is string =>
                      typeof choice === "string" && field.values.includes(choice),
                  )
                  .map((choice) => (
                    <DropdownMenuCheckboxItem
                      key={choice}
                      checked={selected.includes(choice)}
                      closeOnClick={false}
                      className="min-h-10 pointer-coarse:min-h-11"
                      onCheckedChange={(checked) => {
                        const next = checked
                          ? field.values.filter(
                              (item) => item === choice || selected.includes(item),
                            )
                          : selected.filter((item) => item !== choice);
                        void commit(next.length ? next : undefined);
                      }}
                    >
                      {labelValue(choice)}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuGroup>
            ))}
            {hasError && (
              <output role="alert" className="block p-2 text-sm text-tn-error-fg">
                {t("lists.limit", { count: MAX_FILTER_RULES })}
              </output>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {tooltip}
      </Tooltip>
    );
  }
  const result = toNormalFilterTree(draft === undefined ? {} : { [name]: draft }, config);
  return (
    <Tooltip onOpenChange={onOpenChange}>
      <Popover
        open={open}
        onOpenChange={(next, details) => {
          if (!next && accepting.current) {
            details.cancel();
            return;
          }
          generation.current++;
          setOpen(next);
          if (next) {
            setDraft(value);
            setBadNative(false);
            setHasError(false);
            setDraftKey((key) => key + 1);
          }
        }}
      >
        <TooltipTrigger render={<PopoverTrigger render={button} />}>
          <Icon aria-hidden className={cn(TABLE_ICON_FEEDBACK_CLASSES, active && "text-primary")} />
        </TooltipTrigger>
        <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))]">
          <PopoverTitle>{label}</PopoverTitle>
          <FormPresentation profile={{ layout: "inline" }} className="grid gap-2">
            <FilterField
              key={draftKey}
              name={name}
              field={field}
              label={label}
              value={draft}
              invalid={!result.success}
              onChange={(next) => {
                generation.current++;
                setDraft(next);
              }}
              onValidityChange={(valid) => setBadNative(!valid)}
              labelValue={labelValue}
            />
            <Button
              type="button"
              data-form-action=""
              disabled={badNative || !result.success}
              onClick={() => {
                if (accepting.current) {
                  return;
                }
                accepting.current = true;
                const request = generation.current;
                void commit(draft)
                  .then((accepted) => {
                    if (accepted && generation.current === request) {
                      setOpen(false);
                    }
                  })
                  .finally(() => {
                    accepting.current = false;
                  });
              }}
            >
              {t("lists.apply")}
            </Button>
            {hasError && (
              <output role="alert" className="text-sm text-tn-error-fg">
                {t("lists.limit", { count: MAX_FILTER_RULES })}
              </output>
            )}
          </FormPresentation>
        </PopoverContent>
      </Popover>
      {tooltip}
    </Tooltip>
  );
}
