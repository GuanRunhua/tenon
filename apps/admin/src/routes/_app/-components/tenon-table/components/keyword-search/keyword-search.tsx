import { RiSearchFill, RiSearchLine, RiCloseLine } from "@remixicon/react";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { useDebouncedValue } from "#/routes/_app/-hooks/use-debounced-value.ts";
import { KEYWORD_MAX_LENGTH } from "@tenon/contracts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_TOOLBAR_ICON_CLASSES,
} from "../../constants/tenon-table.constants.ts";
type KeywordSearchProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  state?: { syncToUrl: boolean; search: object };
};
// Draft ownership stays private: URL mode follows href, memory mode follows committed list state.
export function KeywordSearch({ value, onChange, placeholder, state }: KeywordSearchProps) {
  const { t } = useTranslation(["common"]);
  const [isExpanded, setIsExpanded] = useState(false);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const syncToUrl = state?.syncToUrl ?? true;
  const href = useRouterState({
    select: (routerState) => (syncToUrl ? routerState.location.href : undefined),
  });
  const source = syncToUrl ? href : state?.search;
  const [draft, setDraft] = useState({ source, sourceValue: value, value });
  const isCurrentDraft = draft.source === source && draft.sourceValue === value;
  // Retire the stored draft, including when the matched keyword catches up with a raw navigation.
  if (!isCurrentDraft) {
    setDraft({ source, sourceValue: value, value });
  }
  const current = isCurrentDraft ? draft.value : value;
  const pending = useMemo(() => ({ source, value: current }), [source, current]);
  const debounced = useDebouncedValue(pending);
  useEffect(() => {
    if (debounced.source === source && debounced.value !== value && debounced.value === current) {
      onChange(debounced.value);
    }
  }, [debounced, source, value, current, onChange]);
  // Only explicit opening moves focus; visibility never owns the draft or debounce timer.
  useEffect(() => {
    if (isExpanded) {
      inputRef.current?.focus();
    }
  }, [isExpanded]);
  // Collapsing retains the mounted input and returns keyboard focus to its disclosure control.
  function collapseSearch() {
    setIsExpanded(false);
    triggerRef.current?.focus();
  }
  const hasKeyword = Boolean(current.trim() || value);
  // The glyph retains the active indication when forced colours flatten button backgrounds.
  const SearchIcon = hasKeyword ? RiSearchFill : RiSearchLine;
  const actionLabel = t(isExpanded ? "lists.hideSearch" : "lists.showSearch");
  const triggerLabel = hasKeyword
    ? t("lists.activeSearch", { action: actionLabel, keyword: current.trim() || value })
    : actionLabel;
  return (
    <div
      className={cn(
        "flex max-w-full min-w-0 flex-1 items-center",
        isExpanded && "basis-full justify-end sm:basis-auto",
      )}
    >
      <div
        inert={!isExpanded}
        aria-hidden={!isExpanded}
        className={cn(
          // Animate the existing mounted input; inner padding protects its focus paint.
          "min-w-0 overflow-hidden transition-[width,opacity] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
          // Collapse the hidden field's footprint without shrinking its exit paint.
          isExpanded
            ? "-my-1 w-[calc(12rem+12px)] opacity-100 md:w-[calc(24rem+12px)]"
            : "-my-2 w-0 opacity-0 duration-150 pointer-coarse:-my-1",
        )}
      >
        <FormPresentation
          profile={{ layout: "inline" }}
          className="relative my-1 mr-2 ml-1 min-w-0"
        >
          <Input
            data-form-has-accessory=""
            ref={inputRef}
            id={inputId}
            type="search"
            value={current}
            maxLength={KEYWORD_MAX_LENGTH}
            aria-label={t("lists.search")}
            placeholder={placeholder ?? t("lists.searchPlaceholder")}
            className="h-10 pr-10 pointer-coarse:h-11 [&::-webkit-search-cancel-button]:appearance-none"
            onChange={(event) =>
              setDraft({ source, sourceValue: value, value: event.target.value })
            }
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                collapseSearch();
              }
            }}
          />
          {current && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-form-accessory=""
              className="absolute top-0 right-0 size-10 shrink-0 pointer-coarse:size-11"
              aria-label={t("lists.clearSearch")}
              onClick={() => {
                setDraft({ source, sourceValue: value, value: "" });
                inputRef.current?.focus();
              }}
            >
              <RiCloseLine aria-hidden="true" className={TABLE_ICON_FEEDBACK_CLASSES} />
            </Button>
          )}
        </FormPresentation>
      </div>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              ref={triggerRef}
              type="button"
              variant="ghost"
              className={cn(
                TABLE_TOOLBAR_ICON_CLASSES,
                "aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50",
                (isExpanded || hasKeyword) &&
                  "forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
              )}
              aria-label={triggerLabel}
              aria-expanded={isExpanded}
              aria-controls={inputId}
              onClick={() => {
                if (isExpanded) {
                  collapseSearch();
                } else {
                  setIsExpanded(true);
                }
              }}
            />
          }
        >
          <SearchIcon
            aria-hidden="true"
            className={cn(
              TABLE_ICON_FEEDBACK_CLASSES,
              (isExpanded || hasKeyword) && "text-primary",
            )}
          />
        </TooltipTrigger>
        <TooltipContent className="max-w-[min(var(--container-xs),var(--available-width))] break-all">
          {triggerLabel}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
