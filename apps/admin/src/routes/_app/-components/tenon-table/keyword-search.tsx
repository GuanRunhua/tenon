import { RiSearchFill, RiSearchLine, RiCloseLine } from "@remixicon/react";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { useDebouncedValue } from "#/routes/_app/-hooks/use-debounced-value.ts";
import { KEYWORD_MAX_LENGTH } from "@tenon/contracts";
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
  const triggerLabel = hasKeyword ? t("lists.activeSearch", { action: actionLabel }) : actionLabel;
  return (
    <div className="flex max-w-full min-w-0 flex-1 items-center">
      <div
        inert={!isExpanded}
        aria-hidden={!isExpanded}
        className={cn(
          // Animate the existing mounted input; inner padding protects its focus paint.
          "-my-1 min-w-0 overflow-hidden transition-[width,opacity] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
          isExpanded
            ? "w-[calc(12rem+12px)] opacity-100 md:w-[calc(24rem+12px)]"
            : "w-0 opacity-0 duration-150",
        )}
      >
        <div className="relative my-1 mr-2 ml-1 min-w-0">
          <Input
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
              className="absolute top-0 right-0 size-10 shrink-0 pointer-coarse:size-11"
              aria-label={t("lists.clearSearch")}
              onClick={() => {
                setDraft({ source, sourceValue: value, value: "" });
                inputRef.current?.focus();
              }}
            >
              <RiCloseLine aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              ref={triggerRef}
              type="button"
              variant={isExpanded || hasKeyword ? "secondary" : "ghost"}
              className={cn(
                "size-10 shrink-0 p-0 pointer-coarse:size-11",
                isExpanded &&
                  "aria-expanded:bg-(--brand-soft) aria-expanded:text-primary aria-expanded:hover:bg-(--brand-soft) aria-expanded:hover:text-primary forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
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
          <SearchIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>{triggerLabel}</TooltipContent>
      </Tooltip>
    </div>
  );
}
