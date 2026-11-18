import { RiSearchLine, RiCloseLine } from "@remixicon/react";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { KEYWORD_MAX_LENGTH } from "@tenon/contracts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_TOOLBAR_ICON_CLASSES,
} from "../../constants/tenon-table.constants.ts";
import { useDebouncedValue } from "../../hooks/use-debounced-value.ts";
type KeywordSearchProps = {
  value: string;
  onChange: (value: string) => void;
  onDraftChange?: () => void;
  placeholder?: string;
  state?: { syncToUrl: boolean; search: object };
  // A phone toolbar's full-width field, shown at all times.
  compact?: boolean;
};
// Draft ownership stays private: URL mode follows href, memory mode follows committed list state.
export function KeywordSearch({
  value,
  onChange,
  onDraftChange,
  placeholder,
  state,
  compact = false,
}: KeywordSearchProps) {
  const { t } = useTranslation(["common"]);
  // Opening or focus sets it and blur, Escape and Clear unset it; a non-empty draft keeps the field
  // open by itself, so a keyword cleared from outside an unfocused field collapses it.
  const [isOpen, setIsOpen] = useState(false);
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
  const retireIntent = useEffectEvent(() => onDraftChange?.());
  // The source owns retirement; callback identity/ordinary metadata renders do not.
  useEffect(() => () => retireIntent(), [source, value]);
  const current = isCurrentDraft ? draft.value : value;
  const isExpanded = compact || isOpen || current !== "";
  const pending = useMemo(() => ({ source, value: current }), [source, current]);
  const debounced = useDebouncedValue(pending);
  const consumed = useRef<typeof debounced | undefined>(undefined);
  const [composing, setComposing] = useState(false);
  useEffect(() => {
    if (
      !composing &&
      consumed.current !== debounced &&
      debounced.source === source &&
      debounced.value !== value &&
      debounced.value === current
    ) {
      consumed.current = debounced;
      onChange(debounced.value);
    }
  }, [debounced, source, value, current, onChange, composing]);
  // Collapsing empties the draft and retains the mounted input; visibility never owns the debounce
  // timer. The trigger renders only while collapsed, so the collapse commits before it takes focus;
  // a compact field never collapses and keeps it.
  function collapseSearch() {
    flushSync(() => {
      setDraft({ source, sourceValue: value, value: "" });
      setIsOpen(false);
    });
    (compact ? inputRef : triggerRef).current?.focus();
  }
  // Collapsed means an empty draft, so the trigger can only name a keyword a clear has yet to commit.
  const hasKeyword = value !== "";
  const triggerLabel = hasKeyword
    ? t("lists.activeSearch", { keyword: value })
    : t("lists.showSearch");
  return (
    <div
      className={cn(
        "flex max-w-full min-w-0 flex-1 items-center",
        isExpanded && !compact && "basis-auto justify-end",
      )}
    >
      <div
        inert={!isExpanded}
        aria-hidden={!isExpanded}
        className={cn(
          // Animate the existing mounted input; inner padding protects its focus paint.
          "tenon-search-motion min-w-0 overflow-hidden",
          // A compact field fills its row.
          compact && "-m-1 grow",
          // Collapse the hidden field's footprint without shrinking its exit paint.
          !compact &&
            (isExpanded
              ? "-my-1 w-[calc(15rem+8px)] opacity-100"
              : "-my-2 w-0 opacity-0 pointer-coarse:-my-1"),
        )}
      >
        <div className="relative m-1 min-w-0">
          <RiSearchLine
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            id={inputId}
            type="search"
            value={current}
            maxLength={KEYWORD_MAX_LENGTH}
            aria-label={t("lists.search")}
            placeholder={placeholder ?? t("lists.searchPlaceholder")}
            className={cn(
              "pr-8 pl-8 pointer-coarse:pr-[max(var(--spacing-tn-touch),2rem)] [&::-webkit-search-cancel-button]:appearance-none",
              // The phone field spans its unpadded row, so its focus ring draws inside the border.
              compact && "h-11 ring-inset",
            )}
            onCompositionStart={() => {
              setComposing(true);
              onDraftChange?.();
            }}
            onCompositionEnd={() => setComposing(false)}
            onFocus={() => setIsOpen(true)}
            onBlur={() => setIsOpen(false)}
            onChange={(event) => {
              onDraftChange?.();
              setDraft({ source, sourceValue: value, value: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (current === "") {
                  collapseSearch();
                } else {
                  onDraftChange?.();
                  setDraft({ source, sourceValue: value, value: "" });
                }
              }
            }}
          />
          {current && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute top-0 right-0 h-full"
              aria-label={t("lists.clearSearch")}
              onClick={() => {
                onDraftChange?.();
                collapseSearch();
              }}
            >
              <RiCloseLine aria-hidden="true" className={TABLE_ICON_FEEDBACK_CLASSES} />
            </Button>
          )}
        </div>
      </div>
      {!isExpanded && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                ref={triggerRef}
                type="button"
                variant="ghost"
                className={cn(
                  TABLE_TOOLBAR_ICON_CLASSES,
                  hasKeyword &&
                    "forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
                )}
                aria-label={triggerLabel}
                aria-expanded={false}
                aria-controls={inputId}
                onClick={() => {
                  flushSync(() => setIsOpen(true));
                  inputRef.current?.focus();
                }}
              />
            }
          >
            <RiSearchLine
              aria-hidden="true"
              className={cn(TABLE_ICON_FEEDBACK_CLASSES, hasKeyword && "text-primary")}
            />
          </TooltipTrigger>
          <TooltipContent className="max-w-[min(var(--container-xs),var(--available-width))] break-all">
            {triggerLabel}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
