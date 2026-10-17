import { Checkbox } from "@base-ui/react/checkbox";
import type { ItemInstance } from "@headless-tree/core";
import {
  RiArrowRightSLine,
  RiCheckLine,
  RiErrorWarningLine,
  RiLoader4Line,
  RiSubtractLine,
} from "@remixicon/react";
import { Fragment } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { splitHighlight } from "#/lib/utils/search-highlight.util.ts";

import type { TreeCheckedState, TreeLoadState } from "../../types/tenon-tree.types.ts";

type TreeRowProps = {
  item: ItemInstance<string>;
  title: string;
  // Keys of the ancestors from the top level down, one indent step (and guide line) each.
  ancestorKeys: readonly string[];
  isDisabled: boolean;
  // Single mode's selection; checkbox rows are never selected.
  isSelected: boolean;
  // Checkbox mode's state; null in single mode.
  checkedState: TreeCheckedState | null;
  loadState: TreeLoadState | undefined;
  // Waiting for its branch to load before the check applies.
  isBusy: boolean;
  showLine: boolean;
  icon: ReactNode;
  // The trimmed search, marked in the title.
  search: string;
  onCheck: () => void;
  onRetry: () => void;
};

const ROW_CLASS = cn(
  // 32px rows (44px on coarse pointers) that span the tree; indentation is inside the row.
  "relative flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-md ps-2 pe-2 text-sm select-none hover:bg-muted pointer-coarse:min-h-11 pointer-coarse:ps-6",
  // Single selection takes the sidebar's current item: Mist fill, 600 weight and a 3 by 16px
  // brand bar at the left edge, which keeps the system highlight in forced colours.
  "aria-selected:bg-muted aria-selected:font-semibold",
  "aria-selected:before:absolute aria-selected:before:top-1/2 aria-selected:before:left-0.5 aria-selected:before:h-4 aria-selected:before:w-0.75 aria-selected:before:-translate-y-1/2 aria-selected:before:rounded-full",
  "aria-selected:before:bg-brand aria-selected:before:forced-color-adjust-none forced-colors:aria-selected:before:bg-[Highlight]",
  // An Admin-drawn composite's opaque 2px outline: on Tab focus, and on the engine's focused row
  // while keys drive the tree, so the outline never waits for a browser focus-visible heuristic.
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring forced-colors:focus-visible:outline-[Highlight]",
  "group-data-keyboard/tree:group-focus-within/tree:data-focused:outline-2 group-data-keyboard/tree:group-focus-within/tree:data-focused:-outline-offset-2 group-data-keyboard/tree:group-focus-within/tree:data-focused:outline-ring",
  "forced-colors:group-data-keyboard/tree:group-focus-within/tree:data-focused:outline-[Highlight]",
  // Disabled rows stay focusable but cannot be chosen.
  "data-disabled:cursor-not-allowed data-disabled:hover:bg-transparent",
);
const TOGGLE_CLASS = cn(
  "relative grid size-5 shrink-0 place-items-center rounded-sm text-muted-foreground",
  // An invisible 24px target that reaches into the indent and stops at the toggle's right edge,
  // so it never covers the checkbox; 44px on coarse pointers, where the indent makes room.
  "after:absolute after:-inset-y-0.5 after:right-0 after:-left-1 hover:bg-foreground/8 hover:text-foreground",
  "pointer-coarse:after:-inset-y-3 pointer-coarse:after:left-auto pointer-coarse:after:w-11",
);
const CHECKBOX_CLASS = cn(
  // shadcn's 16px box (its fixed 4px corners) with an indeterminate state.
  "relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input transition-colors outline-none motion-reduce:transition-none",
  "data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground",
  "data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground",
  // The dark input tint only on empty boxes, so checked boxes keep the full primary fill.
  "dark:not-data-checked:not-data-indeterminate:bg-input/30",
  "data-disabled:cursor-not-allowed data-disabled:opacity-50",
  // A centred 28 by 32px hit area fills the 6px gaps beside the box and the row's height without
  // reaching the chevron's target or the label, so a click on a parent's text expands it; coarse
  // pointers take 44px, which the 8px margins make room for. An explicit size, since insets are
  // measured inside the box's 1px border.
  "after:absolute after:top-1/2 after:left-1/2 after:h-8 after:w-7 after:-translate-1/2 pointer-coarse:mx-2 pointer-coarse:after:size-11",
);

// One treeitem row: guides, chevron or load state, checkbox, icon, title with search marks, and an
// inline load error with Retry. Row clicks bubble to the tree, which tells a chevron click from a
// row click by `data-tree-toggle`; the checkbox and Retry handle their own.
export function TreeRow({
  item,
  title,
  ancestorKeys,
  isDisabled,
  isSelected,
  checkedState,
  loadState,
  isBusy,
  showLine,
  icon,
  search,
  onCheck,
  onRetry,
}: TreeRowProps) {
  const { t } = useTranslation(["common"]);
  // The engine's own click toggles any folder; the tree handles row clicks instead.
  const { onClick: _engineClick, ...rowProps } = item.getProps();
  const isFolder = item.isFolder();
  const isExpanded = isFolder && item.isExpanded();
  const segments = splitHighlight(title, search);
  let toggleIcon: ReactNode = null;
  if (loadState === "loading") {
    toggleIcon = (
      <RiLoader4Line
        aria-hidden="true"
        className="size-4 animate-spin motion-reduce:animate-none"
      />
    );
  } else if (loadState === "error") {
    toggleIcon = <RiErrorWarningLine aria-hidden="true" className="size-4 text-destructive" />;
  } else if (isFolder) {
    toggleIcon = (
      <RiArrowRightSLine
        aria-hidden="true"
        className={cn(
          "size-4 transition-transform duration-150 motion-reduce:transition-none",
          isExpanded && "rotate-90",
        )}
      />
    );
  }
  return (
    <div
      {...rowProps}
      aria-selected={isSelected}
      data-focused={item.isFocused() ? "" : undefined}
      data-disabled={isDisabled ? "" : undefined}
      data-load={loadState}
      className={ROW_CLASS}
    >
      <span aria-hidden="true" className="flex shrink-0 self-stretch">
        {ancestorKeys.map((ancestorKey) => (
          <span
            key={ancestorKey}
            className={cn(
              "relative w-4",
              // The guide sits under its ancestor's chevron centre.
              showLine &&
                "before:absolute before:inset-y-0 before:right-0 before:w-px before:bg-border",
            )}
          />
        ))}
      </span>
      {toggleIcon ? (
        <span data-tree-toggle="" aria-hidden="true" className={TOGGLE_CLASS}>
          {toggleIcon}
        </span>
      ) : (
        <span aria-hidden="true" className="size-5 shrink-0" />
      )}
      {checkedState && (
        <Checkbox.Root
          aria-label={title}
          checked={checkedState === "checked"}
          indeterminate={checkedState === "indeterminate"}
          disabled={isDisabled}
          tabIndex={-1}
          className={CHECKBOX_CLASS}
          onClick={(event) => event.stopPropagation()}
          onCheckedChange={onCheck}
        >
          <Checkbox.Indicator className="grid place-content-center text-current [&>svg]:size-3.5">
            {checkedState === "indeterminate" ? (
              <RiSubtractLine aria-hidden="true" />
            ) : (
              <RiCheckLine aria-hidden="true" />
            )}
          </Checkbox.Indicator>
        </Checkbox.Root>
      )}
      {icon !== null && icon !== undefined && (
        <span
          aria-hidden="true"
          className="flex shrink-0 text-muted-foreground in-aria-selected:text-foreground [&_svg]:size-4"
        >
          {icon}
        </span>
      )}
      <span className={cn("min-w-0 truncate", isDisabled && "text-muted-foreground")}>
        {segments.map((segment) =>
          segment.highlight ? (
            // Select's menu mark: opaque yellow with Ink text (17.0:1 light, 13.0:1 dark), 2px
            // corners and no padding; forced colours use the system mark colours.
            <mark
              key={segment.start}
              className="rounded-[2px] bg-[oklch(0.945_0.129_101.54)] text-[oklch(0.145_0_0)] dark:bg-[oklch(0.86_0.17_95)] forced-colors:bg-[Mark] forced-colors:text-[MarkText]"
            >
              {segment.text}
            </mark>
          ) : (
            <Fragment key={segment.start}>{segment.text}</Fragment>
          ),
        )}
      </span>
      {isBusy && (
        <RiLoader4Line
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
        />
      )}
      {loadState === "error" && (
        <span className="flex flex-wrap items-center gap-x-2 text-xs font-normal text-destructive">
          {t("tree.loadFailed")}
          <Button
            type="button"
            variant="link"
            size="xs"
            tabIndex={-1}
            className="h-auto px-0"
            onClick={(event) => {
              event.stopPropagation();
              onRetry();
            }}
          >
            {t("tree.retry")}
          </Button>
        </span>
      )}
    </div>
  );
}
