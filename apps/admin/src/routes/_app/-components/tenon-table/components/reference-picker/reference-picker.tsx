import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "#/components/ui/combobox.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";
import { useDebouncedValue } from "#/routes/_app/-hooks/use-debounced-value.ts";

import type { ReferenceOption, ReferenceSource } from "../../types/tenon-table.types.ts";

type ReferencePickerProps = {
  source: ReferenceSource;
  label: string;
  nullOption?: ReferenceOption;
  value: readonly string[];
  onChange: (value: string[]) => void;
  resolveOption?: (id: string) => ReferenceOption;
  onPick: (options: readonly ReferenceOption[]) => void;
  invalid?: boolean;
  describedBy?: string;
};

// Searches a page-owned source and edits an ID set; every selection stays named and removable.
export function ReferencePicker({
  source,
  nullOption,
  label,
  value,
  onChange,
  resolveOption,
  onPick,
  invalid = false,
  describedBy,
}: ReferencePickerProps) {
  const { t } = useTranslation(["common"]);
  const [keyword, setKeyword] = useState("");
  const settledKeyword = useDebouncedValue(keyword.trim());
  const { useOptions } = source;
  const result = useOptions(settledKeyword);
  const options = [...(nullOption ? [nullOption] : []), ...result.options];
  const found = new Map(options.map((option) => [option.id, option] as const));
  function getOption(id: string) {
    return found.get(id) ?? resolveOption?.(id) ?? { id, label: getShortReferenceLabel(id) };
  }
  // An unfiltered list leads with selections no result returned, so each one can be removed.
  const missing = settledKeyword === "" ? value.filter((id) => !found.has(id)) : [];
  const items = [...missing, ...options.map((option) => option.id)];
  const isSearching = result.isLoading || keyword.trim() !== settledKeyword;
  let status: string | undefined;
  if (isSearching) {
    status = t("lists.loading");
  } else if (result.isError) {
    status = getErrorMessage(result.error, t);
  } else if (result.hasMore) {
    status = t("lists.referenceMore");
  }
  const selection = value.map((id) => getOption(id).label).join(", ");
  return (
    <Combobox
      multiple
      items={items}
      filter={null}
      value={[...value]}
      onValueChange={(next) => {
        const picked = next.flatMap((id) => {
          const option = found.get(id);
          return option && !value.includes(id) ? [option] : [];
        });
        if (picked.length) {
          onPick(picked);
        }
        onChange(next);
      }}
      inputValue={keyword}
      onInputValueChange={setKeyword}
      itemToStringLabel={(id) => getOption(id).label}
    >
      <ComboboxTrigger
        data-form-control=""
        type="button"
        aria-label={label}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        title={selection || undefined}
        className={cn(
          // Matches the Select triggers beside it in ordinary filters and the condition builder.
          "flex h-10 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none dark:bg-input/30 dark:hover:bg-input/50 pointer-coarse:h-11",
          // The Select trigger's focus, kept visible in forced colours.
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid",
          // The shared disabled and invalid field treatment.
          "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:focus-visible:ring-destructive/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:aria-invalid:focus-visible:ring-destructive/50",
        )}
      >
        <span
          className={cn("min-w-0 flex-1 truncate text-left", !selection && "text-muted-foreground")}
        >
          {selection || t("lists.all", { field: label })}
        </span>
      </ComboboxTrigger>
      <ComboboxContent
        className={cn(
          "min-w-64",
          // The generated popup search is 32px; coarse pointers get the 44px target.
          "pointer-coarse:*:data-[slot=input-group]:h-11 pointer-coarse:**:data-[slot=input-group-control]:h-full",
        )}
      >
        <FormPresentation
          profile={{ layout: "inline" }}
          className="contents [&>[data-slot=input-group]]:m-1 [&>[data-slot=input-group]]:mb-0"
        >
          <ComboboxInput
            showTrigger={false}
            aria-label={t("lists.referenceSearch", { field: label })}
            placeholder={t("lists.referenceSearch", { field: label })}
          />
        </FormPresentation>
        <ComboboxPrimitive.Status className="px-3 pt-2 text-xs text-muted-foreground empty:p-0">
          {status}
        </ComboboxPrimitive.Status>
        {result.isError && result.refetch && !isSearching && (
          <Button
            type="button"
            variant="link"
            className="mx-3 h-10 justify-start px-0 pointer-coarse:h-11"
            onClick={() => void result.refetch?.()}
          >
            {t("navigation.retry")}
          </Button>
        )}
        <ComboboxEmpty>
          {isSearching || result.isError ? null : t("lists.referenceNoMatches")}
        </ComboboxEmpty>
        <ComboboxList>
          {(id: string) => {
            const option = getOption(id);
            return (
              <ComboboxItem key={id} value={id} className="min-h-9 pointer-coarse:min-h-11">
                <span className="grid min-w-0 flex-1">
                  <span className="truncate">{option.label}</span>
                  {option.description && (
                    <span className="truncate text-xs text-muted-foreground">
                      {option.description}
                    </span>
                  )}
                </span>
                {option.deleted && (
                  <Badge variant="secondary" className="shrink-0 rounded-[min(6px,var(--radius))]">
                    {t("lists.referenceDeleted")}
                  </Badge>
                )}
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
