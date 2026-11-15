import type { PopoverRootChangeEventDetails } from "@base-ui/react/popover";
import { RiArrowDownSLine, RiCloseLine, RiSearchLine } from "@remixicon/react";
import { cn } from "cn";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { SELECT_DEFAULT_MAX_TAG_COUNT } from "#/components/tenon/tenon-select-overflow/constants/tenon-select-overflow.constants.ts";
import { TenonSelectOverflow } from "#/components/tenon/tenon-select-overflow/tenon-select-overflow.tsx";
import type { SelectedName } from "#/components/tenon/tenon-select-overflow/types/tenon-select-overflow.types.ts";
import { TreeView } from "#/components/tenon/tenon-tree/components/tree-view/tree-view.tsx";
import { useTreeStore } from "#/components/tenon/tenon-tree/hooks/use-tree-store.ts";
import type { TreeViewHandle } from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";
import { searchTree } from "#/components/tenon/tenon-tree/utils/tree-search.util.ts";
import {
  getAncestorKeys,
  isUnloaded,
} from "#/components/tenon/tenon-tree/utils/tree-store.util.ts";
import { Button } from "#/components/ui/button.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { FORM_CONTROL_CLASS } from "#/components/ui/input.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";

import { TreeSelectPath } from "./components/tree-select-path/tree-select-path.tsx";
import { TreeSelectTag } from "./components/tree-select-tag/tree-select-tag.tsx";
import type { TenonTreeSelectProps } from "./types/tenon-tree-select.types.ts";
import { getNodePath, removeCheckedValue } from "./utils/tree-select-value.util.ts";

const NO_KEYS: readonly string[] = [];

// Picks one node or checks several from a hierarchy in a popup: a search above a TenonTree, which
// the field and popup share one store for, so names of loaded nodes stay known. ArrowDown or Enter
// in the search moves focus into the tree and ArrowUp on its first row returns; Escape closes and
// returns focus to the field. A single pick closes the popup, checking keeps it open. The field
// shows the path or name, or up to three tags with × and a "+n" list like Tenon Select's.
export function TenonTreeSelect<TNode extends object>(props: TenonTreeSelectProps<TNode>) {
  const { t } = useTranslation(["common"]);
  const {
    display = "path",
    placeholder,
    allowClear = false,
    disabled = false,
    showLine,
    icon,
  } = props;
  const treeStore = useTreeStore({
    treeData: props.treeData,
    fieldNames: props.fieldNames,
    loadChildren: props.loadChildren,
  });
  const { store } = treeStore;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = props.open ?? uncontrolledOpen;
  const [search, setSearch] = useState("");
  const [expandedKeys, setExpandedKeys] = useState(props.defaultExpandedKeys ?? NO_KEYS);
  // The open state the popup last applied, so a controlling caller's changes take effect too.
  const [appliedOpen, setAppliedOpen] = useState(false);
  const searchResult = useMemo(() => searchTree(store, search), [store, search]);
  const boxRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const treeRef = useRef<TreeViewHandle>(null);
  const tagRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const baseId = useId();
  const triggerId = props.id ?? `${baseId}-trigger`;
  const valueId = `${baseId}-value`;
  const clearTextId = `${baseId}-clear`;
  const labelledBy = props["aria-labelledby"];
  const ariaLabel = props["aria-label"];
  let values = NO_KEYS;
  if (props.multiple === true) {
    values = props.value;
  } else if (props.value !== null) {
    values = [props.value];
  }
  const shownValues = props.multiple === true ? values.slice(0, SELECT_DEFAULT_MAX_TAG_COUNT) : [];
  const foldedValues = props.multiple === true ? values.slice(SELECT_DEFAULT_MAX_TAG_COUNT) : [];
  // Opening expands the path to every selected node; closing clears the search.
  if (appliedOpen !== isOpen) {
    setAppliedOpen(isOpen);
    if (isOpen) {
      const shown = new Set(expandedKeys);
      const added = [...new Set(values.flatMap((key) => getAncestorKeys(store, key)))].filter(
        (key) => !shown.has(key),
      );
      if (added.length > 0) {
        setExpandedKeys([...expandedKeys, ...added]);
      }
    } else {
      setSearch("");
    }
  }
  // After a tag is removed by key, focus moves to the tag that took its place, or the field.
  const tagFocusIndex = useRef<number | null>(null);
  useEffect(() => {
    const index = tagFocusIndex.current;
    if (index === null) {
      return;
    }
    tagFocusIndex.current = null;
    const tags = tagRefs.current.filter((tag) => tag !== null);
    (tags[Math.min(index, tags.length - 1)] ?? triggerRef.current)?.focus();
  }, [values]);
  // A key the store does not hold yet shows the caller's label for it, else the key itself.
  const getUnloadedTitle = (key: string) => props.valueLabels?.[key] ?? key;
  const getTitle = (key: string) => store.entries.get(key)?.title ?? getUnloadedTitle(key);
  const getPath = (key: string) =>
    store.entries.has(key) ? getNodePath(store, key) : [{ key, title: getUnloadedTitle(key) }];
  const getPathText = (key: string) =>
    getPath(key)
      .map(({ title }) => title)
      .join(" / ");
  // The "+n" list names its values as Tenon Select's list does.
  const getName = (key: string): SelectedName<string> => ({
    status: "known",
    option: { value: key, label: getTitle(key) },
  });

  // Read-only text wraps rather than truncating: the whole path, or the name.
  if (props.readOnly) {
    if (props.multiple !== true) {
      return props.value === null ? null : (
        <span className="min-w-0 wrap-anywhere">
          {display === "path" ? getPathText(props.value) : getTitle(props.value)}
        </span>
      );
    }
    return values.length === 0 ? null : (
      <span className="flex min-w-0 flex-wrap items-center gap-1">
        <span role="list" className="contents">
          {shownValues.map((key) => (
            <TreeSelectTag key={key} title={getTitle(key)} pathText={getPathText(key)} />
          ))}
        </span>
        {foldedValues.length > 0 && (
          <TenonSelectOverflow
            values={foldedValues}
            getName={getName}
            isDisabled={disabled}
            labelId={labelledBy}
          />
        )}
      </span>
    );
  }

  // The field's own open or close request; a controlling caller applies it through onOpenChange.
  function changeOpen(next: boolean) {
    if (next === isOpen || (next && disabled)) {
      return;
    }
    if (props.open === undefined) {
      setUncontrolledOpen(next);
    }
    props.onOpenChange?.(next);
  }
  function handleOpenChange(next: boolean, details: PopoverRootChangeEventDetails) {
    changeOpen(next);
    // Focus left with this close, so the field is done with.
    if (!next && (details.reason === "outside-press" || details.reason === "focus-out")) {
      props.onBlur?.();
    }
  }
  function choose(key: string) {
    if (props.multiple !== true && key !== props.value) {
      props.onValueChange(key);
    }
    changeOpen(false);
  }
  function clear() {
    if (props.multiple === true) {
      props.onValueChange([]);
    } else {
      props.onValueChange(null);
    }
    triggerRef.current?.focus();
  }
  // Removing a value unchecks its node, so the cascade applies: a region's tag takes its branch.
  function removeValue(key: string) {
    if (props.multiple !== true) {
      return values;
    }
    const next = removeCheckedValue(
      store,
      props.value,
      key,
      props.checkedStrategy ?? "all",
      props.checkStrictly === true,
    );
    props.onValueChange(next);
    return next;
  }
  function clearSearch() {
    setSearch("");
    searchRef.current?.focus();
  }
  // As Tenon Select's input: ArrowDown and ArrowUp open; a multiple field's ArrowLeft moves onto
  // its last tag and Backspace removes its last value.
  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      changeOpen(true);
      return;
    }
    if (props.multiple !== true) {
      return;
    }
    const lastValue = values.at(-1);
    if (event.key === "ArrowLeft" && shownValues.length > 0) {
      event.preventDefault();
      tagRefs.current[shownValues.length - 1]?.focus();
    } else if (event.key === "Backspace" && lastValue !== undefined) {
      event.preventDefault();
      removeValue(lastValue);
    }
  }
  // As Base UI's Combobox chips: ArrowLeft and ArrowRight move between tags and past the ends to
  // the field, Backspace or Delete removes the tag, Enter or Space returns to the field and
  // ArrowDown or ArrowUp opens the popup.
  function handleTagKeyDown(event: KeyboardEvent<HTMLSpanElement>, key: string, index: number) {
    const { key: pressed } = event;
    if (pressed === "ArrowLeft") {
      event.preventDefault();
      (tagRefs.current[index - 1] ?? triggerRef.current)?.focus();
    } else if (pressed === "ArrowRight") {
      event.preventDefault();
      (tagRefs.current[index + 1] ?? triggerRef.current)?.focus();
    } else if (pressed === "Backspace" || pressed === "Delete") {
      event.preventDefault();
      tagFocusIndex.current = index;
      removeValue(key);
    } else if (pressed === "Enter" || pressed === " ") {
      event.preventDefault();
      triggerRef.current?.focus();
    } else if (pressed === "ArrowDown" || pressed === "ArrowUp") {
      event.preventDefault();
      triggerRef.current?.focus();
      changeOpen(true);
    }
  }
  // ArrowDown or Enter enters the tree: the selected node when it shows, else the first match.
  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "Enter") {
      event.preventDefault();
      treeRef.current?.focusRow(values[0]);
    }
  }
  // Focus moving into the popup or within the field keeps the field active.
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!isOpen && !event.currentTarget.contains(event.relatedTarget)) {
      props.onBlur?.();
    }
  }

  const hasValue = values.length > 0;
  const isClearShown = allowClear && hasValue && !disabled;
  // The field's label names the trigger and Clear; a single field adds its visible value.
  const nameIds = [
    labelledBy ?? (ariaLabel === undefined ? undefined : triggerId),
    props.multiple !== true && hasValue ? valueId : undefined,
  ].filter(Boolean);
  const clearName = labelledBy
    ? { "aria-labelledby": `${clearTextId} ${labelledBy}` }
    : {
        "aria-label":
          ariaLabel === undefined ? t("form.clearSelection") : `${t("form.clear")} ${ariaLabel}`,
      };
  const treeName = labelledBy ? { "aria-labelledby": labelledBy } : { "aria-label": ariaLabel };
  // The popup tree's props in both modes.
  const treeProps = {
    ref: treeRef,
    treeStore,
    ...treeName,
    expandedKeys,
    onExpandedKeysChange: setExpandedKeys,
    search: searchResult,
    onClearSearch: clearSearch,
    showLine,
    icon,
    onExitStart: () => searchRef.current?.focus(),
  };
  let content = <span className="min-w-0 truncate text-muted-foreground">{placeholder}</span>;
  if (props.multiple !== true && props.value !== null) {
    content = <TreeSelectPath id={valueId} path={getPath(props.value)} display={display} />;
  } else if (hasValue) {
    content = (
      <>
        <span role="list" className="contents">
          {shownValues.map((key, index) => (
            <TreeSelectTag
              key={key}
              ref={(element) => {
                tagRefs.current[index] = element;
              }}
              title={getTitle(key)}
              pathText={getPathText(key)}
              onKeyDown={disabled ? undefined : (event) => handleTagKeyDown(event, key, index)}
              onRemove={
                disabled
                  ? undefined
                  : () => {
                      removeValue(key);
                      triggerRef.current?.focus();
                    }
              }
            />
          ))}
        </span>
        {foldedValues.length > 0 && (
          <span className="pointer-events-auto flex">
            <TenonSelectOverflow
              values={foldedValues}
              getName={getName}
              isDisabled={disabled}
              labelId={labelledBy}
              removal={{
                getText: getTitle,
                onRemove: (key) => {
                  // Once nothing is folded the list closes; focus returns to the field.
                  if (removeValue(key).length <= SELECT_DEFAULT_MAX_TAG_COUNT) {
                    triggerRef.current?.focus();
                  }
                },
              }}
            />
          </span>
        )}
      </>
    );
  }
  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      {/* The trigger covers the whole box beneath its content, so a press anywhere but a button
          opens the popup; the box draws the control and its focus and error states. */}
      <div
        ref={boxRef}
        data-form-control=""
        className={cn(
          "tenon-tree-select relative flex min-h-(--form-control-min-height,--spacing(8)) w-full min-w-0 items-center gap-1.5 border-(--form-control-border,var(--input)) bg-(--form-control-background,transparent) py-1 ps-2.5 pe-2 text-(length:--form-control-font-size,var(--text-sm))/(--text-sm--line-height) transition-colors dark:bg-(--form-control-background,color-mix(in_oklab,var(--input)_30%,transparent)) pointer-coarse:min-h-(--form-control-min-height,--spacing(11))",
          FORM_CONTROL_CLASS,
          "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          "has-aria-invalid:border-tn-error-solid has-aria-invalid:ring-3 has-aria-invalid:ring-tn-error-solid/20 has-aria-invalid:focus-within:ring-tn-error-solid/50 dark:has-aria-invalid:border-tn-error-solid/50 dark:has-aria-invalid:ring-tn-error-solid/40",
          "has-disabled:cursor-not-allowed has-disabled:opacity-50",
          "has-data-[slot=tree-select-tag]:ps-1",
        )}
        onBlur={handleBlur}
      >
        <PopoverTrigger
          ref={triggerRef}
          id={triggerId}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-labelledby={nameIds.join(" ") || undefined}
          aria-describedby={props["aria-describedby"]}
          aria-invalid={props["aria-invalid"]}
          className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none disabled:cursor-not-allowed"
          onKeyDown={handleTriggerKeyDown}
        />
        <span className="pointer-events-none relative flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {content}
        </span>
        <span className="pointer-events-none relative flex shrink-0 items-center gap-1 text-muted-foreground">
          {isClearShown && (
            <>
              {labelledBy && (
                <span id={clearTextId} hidden>
                  {t("form.clear")}
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                data-tree-select-clear=""
                className="pointer-events-auto"
                {...clearName}
                onClick={clear}
              >
                <RiCloseLine aria-hidden="true" />
              </Button>
            </>
          )}
          <RiArrowDownSLine aria-hidden="true" className="size-4" />
        </span>
      </div>
      <PopoverContent
        anchor={boxRef}
        align="start"
        initialFocus={searchRef}
        {...treeName}
        className="w-(--anchor-width) max-w-(--available-width) min-w-64 gap-1 p-1"
      >
        <InputGroup className="pointer-coarse:h-11">
          <InputGroupAddon>
            <RiSearchLine aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchRef}
            type="search"
            value={search}
            placeholder={t("tree.search")}
            aria-label={t("tree.search")}
            // A named Clear replaces Chromium's own cancel glyph.
            className="[&::-webkit-search-cancel-button]:appearance-none"
            onChange={(event) => setSearch(event.currentTarget.value)}
            onKeyDown={handleSearchKeyDown}
          />
          {search && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={t("tree.clearSearch")}
                onClick={clearSearch}
              >
                <RiCloseLine aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
        <div className="max-h-72 overflow-y-auto">
          {props.multiple === true ? (
            <TreeView
              {...treeProps}
              checkable
              checkStrictly={props.checkStrictly}
              checkedStrategy={props.checkedStrategy}
              checkedKeys={props.value}
              onCheckedKeysChange={props.onValueChange}
            />
          ) : (
            <TreeView
              {...treeProps}
              leafOnly={props.leafOnly}
              selectedKey={props.value}
              onSelectedKeyChange={choose}
            />
          )}
        </div>
        {searchResult && searchResult.matchKeys.size > 0 && (
          <p className="px-2 text-xs text-muted-foreground">
            {t("tree.matches", { count: searchResult.matchKeys.size })}
          </p>
        )}
        {searchResult && [...store.entries.keys()].some((key) => isUnloaded(store, key)) && (
          <p className="px-2 pb-1 text-xs text-muted-foreground">{t("tree.unloadedNote")}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
