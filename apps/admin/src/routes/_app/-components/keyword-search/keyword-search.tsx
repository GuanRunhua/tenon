import { RiSearchLine, RiCloseLine } from "@remixicon/react";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useDebouncedValue } from "#/routes/_app/-hooks/use-debounced-value.ts";
import { KEYWORD_MAX_LENGTH } from "@tenon/contracts";
type KeywordSearchProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
};
// Every URL change retires typing from the previous history entry, even when its keyword is equal.
export function KeywordSearch({ value, onChange, placeholder }: KeywordSearchProps) {
  const { t } = useTranslation(["common"]);
  const source = useRouterState({ select: (state) => state.location.href });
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
  return (
    <div className="relative min-w-48 flex-1 md:max-w-96">
      <RiSearchLine
        className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        value={current}
        maxLength={KEYWORD_MAX_LENGTH}
        aria-label={t("lists.search")}
        placeholder={placeholder ?? t("lists.searchPlaceholder")}
        className="h-10 pr-10 pl-9 pointer-coarse:h-11"
        onChange={(event) => setDraft({ source, sourceValue: value, value: event.target.value })}
      />
      {current && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute top-0 right-0 size-10 pointer-coarse:size-11"
          aria-label={t("lists.clearSearch")}
          onClick={() => setDraft({ source, sourceValue: value, value: "" })}
        >
          <RiCloseLine aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
