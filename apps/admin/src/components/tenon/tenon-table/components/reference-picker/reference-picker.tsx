import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { useQueries } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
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
import { FORM_CONTROL_CLASS } from "#/components/ui/input.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";

import { useDebouncedValue } from "../../hooks/use-debounced-value.ts";
import type {
  ReferenceDefinition,
  ReferenceOption,
  ReferenceSource,
} from "../../types/tenon-table.types.ts";

type ReferencePickerProps = {
  source: ReferenceSource;
  label: string;
  value: readonly string[];
  onChange: (value: string[]) => void;
  resolveOption?: (id: string) => ReferenceOption;
  onPick: (options: readonly ReferenceOption[]) => void;
  invalid?: boolean;
  describedBy?: string;
};

// Searches a page-owned source and edits an ID set; every selection stays named and removable.
export function ReferencePicker(props: ReferencePickerProps) {
  return props.source.withDefinition((definition) => (
    <ReferenceQueryPicker {...props} definition={definition} />
  ));
}

// A stable component preserves search, menu and focus when a page rebuilds its source declaration.
function ReferenceQueryPicker<FnData, QueryError, Data, Key extends QueryKey>({
  label,
  value,
  onChange,
  resolveOption,
  onPick,
  invalid = false,
  describedBy,
  definition,
}: ReferencePickerProps & { definition: ReferenceDefinition<FnData, QueryError, Data, Key> }) {
  const { t } = useTranslation(["common"]);
  const [keyword, setKeyword] = useState("");
  const settledKeyword = useDebouncedValue(keyword.trim());
  const pages = [definition.getQueryOptions({ search: settledKeyword, pageParam: null })];
  const results = useQueries({ queries: pages.map((page) => ({ ...page })) });
  const result = results[0];
  // A disabled observer does not own another consumer's shared paused read.
  const isPaused = result?.isEnabled === true && result.isPaused;
  const pausedMessage = usePausedReadMessage(isPaused);
  const data = result?.isPlaceholderData ? undefined : result?.data;
  const page = data === undefined ? undefined : definition.transform(data);
  const options = (page?.options ?? []).map(({ value: _value, ...option }) => option);
  const found = new Map(options.map((option) => [option.id, option] as const));
  function getOption(id: string) {
    return found.get(id) ?? resolveOption?.(id) ?? { id, label: getShortReferenceLabel(id) };
  }
  // An unfiltered list leads with selections no result returned, so each one can be removed.
  const missing = settledKeyword === "" ? value.filter((id) => !found.has(id)) : [];
  const items = [...missing, ...options.map((option) => option.id)];
  const isSearching =
    result?.isLoading || result?.isPlaceholderData || keyword.trim() !== settledKeyword;
  let status: string | undefined;
  if (pausedMessage) {
    status = pausedMessage;
  } else if (isSearching) {
    status = t("lists.loading");
  } else if (result?.isError) {
    status = getErrorMessage(result.error, t);
  } else if (page?.isTruncated) {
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
          "flex h-(--form-control-box-height,--spacing(10)) min-h-(--form-control-min-height,auto) w-full min-w-0 items-center justify-between gap-1.5 border-(--form-control-border,var(--input)) bg-(--form-control-background,transparent) py-(--form-control-padding-block,--spacing(2)) pr-2 pl-2.5 text-(length:--form-control-font-size,var(--text-sm))/(--text-sm--line-height) whitespace-nowrap transition-colors outline-none select-none dark:bg-(--form-control-background,color-mix(in_oklab,var(--input)_30%,transparent)) dark:hover:bg-(--form-control-background,color-mix(in_oklab,var(--input)_50%,transparent)) pointer-coarse:h-(--form-control-box-height,--spacing(11))",
          FORM_CONTROL_CLASS,
          // The Select trigger's focus, kept visible in forced colours.
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid",
          // The shared disabled and invalid field treatment.
          "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-tn-error-solid aria-invalid:ring-3 aria-invalid:ring-tn-error-solid/20 aria-invalid:focus-visible:ring-tn-error-solid/50 dark:aria-invalid:border-tn-error-solid/50 dark:aria-invalid:ring-tn-error-solid/40 dark:aria-invalid:focus-visible:ring-tn-error-solid/50",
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
          className="contents *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0"
        >
          <ComboboxInput
            showTrigger={false}
            // Inside a field, Base UI labels the input by the field label, which would outrank
            // the search's own name; only the trigger takes the field label.
            aria-labelledby={undefined}
            aria-label={t("lists.referenceSearch", { field: label })}
            placeholder={t("lists.referenceSearch", { field: label })}
          />
        </FormPresentation>
        <ComboboxPrimitive.Status className="px-3 pt-2 text-xs text-muted-foreground empty:p-0">
          {status}
        </ComboboxPrimitive.Status>
        {result?.isError && !isPaused && !isSearching && (
          <Button
            type="button"
            variant="link"
            className="mx-3 h-10 justify-start px-0 pointer-coarse:h-11"
            onClick={() => void result.refetch()}
          >
            {t("navigation.retry")}
          </Button>
        )}
        <ComboboxEmpty>
          {isPaused || isSearching || result?.isError ? null : t("lists.referenceNoMatches")}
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
