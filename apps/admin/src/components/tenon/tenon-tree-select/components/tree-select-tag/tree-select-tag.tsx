import { RiCloseLine } from "@remixicon/react";
import type { KeyboardEvent, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";

type TreeSelectTagProps = {
  ref?: Ref<HTMLSpanElement>;
  title: string;
  // The full path, shown on hover.
  pathText: string;
  // An editable field's tag takes focus from the arrow keys and removes its node with ×.
  onKeyDown?: (event: KeyboardEvent<HTMLSpanElement>) => void;
  onRemove?: () => void;
};

// One selected node as Tenon Select's chips show a value: a 21px muted tag with a pointer-only ×,
// a Badge listed as TenonFormTagInput lists its tags. A tag the arrow keys reach takes the opaque
// 2px outline of Tenon Select's tags instead of the Badge ring.
export function TreeSelectTag({ ref, title, pathText, onKeyDown, onRemove }: TreeSelectTagProps) {
  const { t } = useTranslation(["common"]);
  return (
    <Badge
      ref={ref}
      role="listitem"
      variant="secondary"
      // The field's arrow keys move focus between tags; a tag is never a Tab stop.
      tabIndex={onKeyDown ? -1 : undefined}
      data-slot="tree-select-tag"
      title={pathText}
      className="h-[calc(--spacing(5.25))] max-w-full min-w-0 shrink overflow-visible rounded-sm border-0 bg-muted px-1.5 text-foreground focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring has-data-[slot=tree-select-tag-remove]:pr-0"
      onKeyDown={onKeyDown}
    >
      <span className="min-w-0 truncate">{title}</span>
      {onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          tabIndex={-1}
          data-slot="tree-select-tag-remove"
          className="pointer-events-auto -ml-1 opacity-50 hover:opacity-100"
          aria-label={t("form.removeValue", { name: title })}
          onClick={onRemove}
        >
          <RiCloseLine aria-hidden="true" />
        </Button>
      )}
    </Badge>
  );
}
