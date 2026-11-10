import { hotkeysCoreFeature, syncDataLoaderFeature } from "@headless-tree/core";
import type { FeatureImplementation, ItemInstance, Updater } from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import { RiSearchLine } from "@remixicon/react";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";

import { TREE_ROOT_KEY, TYPEAHEAD_RESET_MS } from "../../constants/tenon-tree.constants.ts";
import { useTreeChecked } from "../../hooks/use-tree-checked.ts";
import { useTreeExpansion } from "../../hooks/use-tree-expansion.ts";
import type {
  TenonTreeCheckProps,
  TenonTreeSingleProps,
  TenonTreeViewProps,
  TreeSearch,
  TreeStoreState,
  TreeViewHandle,
} from "../../types/tenon-tree.types.ts";
import { findTypeaheadIndex } from "../../utils/tree-search.util.ts";
import { getAncestorKeys, getChildKeys, isFolder } from "../../utils/tree-store.util.ts";
import { TreeRow } from "../tree-row/tree-row.tsx";

type TreeViewProps<TNode> = Omit<TenonTreeViewProps<TNode>, "searchValue"> &
  (TenonTreeSingleProps<TNode> | TenonTreeCheckProps) & {
    // The owner's store, so a TreeSelect's field and popup tree read the same loaded nodes.
    treeStore: TreeStoreState<TNode>;
    // The owner's search over that store, so a TreeSelect's match count reads the same result.
    search: TreeSearch | null;
    ref?: Ref<TreeViewHandle>;
    // ArrowUp on the first row leaves the tree here, such as for a popup's search above it.
    onExitStart?: () => void;
  };

// headless-tree moves DOM focus on a timer (a setTimeout plus a 20ms poll), so after an arrow key
// the old row kept focus, and its ring, for 60–300ms. Focus the engine's focused row at once when
// it is rendered, and fall back to the engine's deferred focus for a row that is not.
const immediateFocusFeature: FeatureImplementation<string> = {
  key: "tenon-immediate-focus",
  treeInstance: {
    updateDomFocus: ({ tree, prev }) => {
      const element = tree.getFocusedItem()?.getElement();
      if (element?.isConnected) {
        element.focus();
      } else {
        prev?.();
      }
    },
  },
};
// The engine's selection, checkbox, search and expand-all features stay out: Tenon owns single
// selection, the checked value, filtering and `*`, and the selection feature's Ctrl/Shift
// multi-select keys do not apply.
const TREE_FEATURES = [syncDataLoaderFeature, hotkeysCoreFeature, immediateFocusFeature];

// TenonTree's view over a store its owner keeps: rows, row clicks, keys and the search's empty
// state. TenonTree owns its store; TenonTreeSelect shares one between its field and popup tree.
export function TreeView<TNode extends object>(props: TreeViewProps<TNode>) {
  // headless-tree mutates its tree and item instances in place, so React Compiler's memoization
  // would keep stale rows; its guide offers this opt-out or an entry with a different hook API.
  "use no memo";
  const { t } = useTranslation(["common"]);
  const {
    treeStore,
    search,
    ref,
    onExitStart,
    onClearSearch,
    showLine = false,
    icon,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
  } = props;
  const isCheckable = props.checkable === true;
  const { store, loadStates, loadEntry, loadBranch } = treeStore;
  const expansion = useTreeExpansion({
    store,
    search,
    loadStates,
    expandedKeys: props.expandedKeys,
    defaultExpandedKeys: props.defaultExpandedKeys,
    onExpandedKeysChange: props.onExpandedKeysChange,
    onExpandUnloaded: (key) => {
      const entry = store.entries.get(key);
      if (entry) {
        void loadEntry(entry);
      }
    },
  });
  const checking = useTreeChecked({
    isCheckable,
    isStrict: props.checkable === true && props.checkStrictly === true,
    strategy: (props.checkable === true && props.checkedStrategy) || "all",
    checkedKeys: props.checkable === true ? props.checkedKeys : undefined,
    onCheckedKeysChange: props.checkable === true ? props.onCheckedKeysChange : undefined,
    store,
    loadStates,
    loadEntry,
    loadBranch,
  });
  const [ownSelectedKey, setOwnSelectedKey] = useState<string | null>(null);
  let selectedKey: string | null = null;
  if (props.checkable !== true) {
    selectedKey = props.selectedKey === undefined ? ownSelectedKey : props.selectedKey;
  }
  const isLeafOnly = props.checkable !== true && props.leafOnly === true;
  const typeahead = useRef<{ keys: string[]; typedAt: number }>({ keys: [], typedAt: 0 });

  const tree = useTree<string>({
    rootItemId: TREE_ROOT_KEY,
    initialState: {
      focusedItem: selectedKey !== null && store.entries.has(selectedKey) ? selectedKey : null,
    },
    // Only `expandedItems` is controlled, and its identity changes only with its content, the
    // store or the search; a new array every render would rebuild the rows on every render.
    state: { expandedItems: expansion.shownKeys },
    setExpandedItems: (updater: Updater<string[]>) =>
      expansion.setExpandedKeys(
        typeof updater === "function" ? updater([...expansion.shownKeys]) : updater,
      ),
    getItemName: (item) => store.entries.get(item.getId())?.title ?? "",
    isItemFolder: (item) => isFolder(store, item.getId()),
    dataLoader: {
      getItem: (itemId) => itemId,
      getChildren: (itemId) => {
        const childKeys = getChildKeys(store, itemId === TREE_ROOT_KEY ? null : itemId);
        return search ? childKeys.filter((key) => search.visibleKeys.has(key)) : [...childKeys];
      },
    },
    features: TREE_FEATURES,
  });
  const items = tree.getItems();

  // Keep one tabbable row: when the focused node is filtered out or hidden under a collapsed
  // ancestor, focus moves to its nearest visible ancestor, or the first row.
  useEffect(() => {
    const focusedKey = tree.getState().focusedItem;
    const firstItem = items[0];
    if (!firstItem || focusedKey === null || items.some((item) => item.getId() === focusedKey)) {
      return;
    }
    const visibleKeys = new Set(items.map((item) => item.getId()));
    const fallbackKey =
      getAncestorKeys(store, focusedKey).find((key) => visibleKeys.has(key)) ?? firstItem.getId();
    tree.getItemInstance(fallbackKey).setFocused();
  });

  // Focus enters from outside with the keyboard ring on: on the preferred row when it shows and
  // matches a search, else on the first match, else on the first row.
  useImperativeHandle(ref, () => ({
    focusRow: (preferredKey) => {
      const candidates = search
        ? items.filter((item) => search.matchKeys.has(item.getId()))
        : items;
      const target =
        candidates.find((item) => item.getId() === preferredKey) ?? candidates[0] ?? items[0];
      if (!target) {
        return false;
      }
      tree.getElement()?.setAttribute("data-keyboard", "");
      target.setFocused();
      tree.updateDomFocus();
      return true;
    },
  }));

  function toggleExpanded(item: ItemInstance<string>) {
    if (item.isExpanded()) {
      item.collapse();
    } else {
      item.expand();
    }
  }

  function select(key: string) {
    const entry = store.entries.get(key);
    if (props.checkable === true || !entry || entry.isDisabled) {
      return;
    }
    if (props.selectedKey === undefined) {
      setOwnSelectedKey(key);
    }
    props.onSelectedKeyChange?.(key, entry.node);
  }

  // Enter and Space: check any node, or select; a `leafOnly` parent expands instead.
  function activate(item: ItemInstance<string>) {
    const key = item.getId();
    if (isCheckable) {
      void checking.toggle(key);
    } else if (isLeafOnly && item.isFolder()) {
      toggleExpanded(item);
    } else {
      select(key);
    }
  }

  // The chevron expands. Otherwise a checkbox tree's parent row expands and its leaf row checks,
  // and a single tree's row selects, or expands a `leafOnly` parent.
  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) {
      return;
    }
    const row = event.target.closest('[role="treeitem"]');
    const item = items.find((candidate) => candidate.getElement() === row);
    if (!item) {
      return;
    }
    item.setFocused();
    if (event.target.closest("[data-tree-toggle]") || (isCheckable && item.isFolder())) {
      toggleExpanded(item);
    } else {
      activate(item);
    }
  }

  // The checkbox always checks; focus returns to its row.
  function handleCheck(item: ItemInstance<string>) {
    item.setFocused();
    tree.updateDomFocus();
    void checking.toggle(item.getId());
  }

  function handleRetry(item: ItemInstance<string>) {
    item.setFocused();
    tree.updateDomFocus();
    item.expand();
  }

  // `*` expands every sibling folder of the focused row (WAI-ARIA APG tree view).
  function expandSiblings(item: ItemInstance<string>) {
    const parentKey = store.entries.get(item.getId())?.parentKey ?? null;
    const siblingKeys = getChildKeys(store, parentKey).filter(
      (key) => isFolder(store, key) && (!search || search.visibleKeys.has(key)),
    );
    const shown = new Set(expansion.shownKeys);
    const added = siblingKeys.filter((key) => !shown.has(key));
    if (added.length > 0) {
      expansion.setExpandedKeys([...expansion.shownKeys, ...added]);
    }
  }

  // Type-ahead moves to the next visible row whose title starts with the typed text.
  function moveByTypeahead(character: string) {
    const now = Date.now();
    const buffer = typeahead.current;
    buffer.keys =
      now - buffer.typedAt > TYPEAHEAD_RESET_MS ? [character] : [...buffer.keys, character];
    buffer.typedAt = now;
    const focusedKey = tree.getFocusedItem()?.getId();
    const index = findTypeaheadIndex(
      items.map((item) => item.getItemName()),
      items.findIndex((item) => item.getId() === focusedKey),
      buffer.keys,
    );
    const target = items[index];
    if (target) {
      target.setFocused();
      tree.updateDomFocus();
    }
  }

  // ArrowUp on the first row leaves for the owner's control above the tree. This runs in the
  // capture phase, before the engine's own listener on the tree element sees the key.
  function handleKeyDownCapture(event: KeyboardEvent<HTMLDivElement>) {
    if (
      onExitStart &&
      event.key === "ArrowUp" &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      event.target instanceof Element &&
      event.target.getAttribute("role") === "treeitem" &&
      tree.getFocusedItem()?.getId() === items[0]?.getId()
    ) {
      event.preventDefault();
      event.stopPropagation();
      onExitStart();
    }
  }

  // Tenon's keys: Enter/Space, `*` and type-ahead, none of which the loaded engine features use.
  // The engine's own listener on the tree element handles the arrows, Home and End first. The
  // keyboard ring follows the engine's focused row while `data-keyboard` is set: any key sets it
  // and a pointer clears it, as DOM attributes without a render, so the ring does not depend on a
  // browser's focus-visible heuristic for script focus.
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    event.currentTarget.setAttribute("data-keyboard", "");
    const focusedItem = tree.getFocusedItem();
    if (
      !focusedItem ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.nativeEvent.isComposing ||
      !(event.target instanceof Element) ||
      event.target.getAttribute("role") !== "treeitem"
    ) {
      return;
    }
    const { key } = event;
    // The engine handles these without stopping the page from scrolling.
    if (key === "Home" || key === "End" || key === "ArrowLeft" || key === "ArrowRight") {
      event.preventDefault();
      return;
    }
    const isCharacter = key.length === 1 && key.trim() !== "";
    if (key !== "Enter" && key !== " " && !isCharacter) {
      return;
    }
    event.preventDefault();
    if (key === "Enter" || key === " ") {
      activate(focusedItem);
    } else if (key === "*") {
      expandSiblings(focusedItem);
    } else {
      moveByTypeahead(key);
    }
  }

  // Focus that arrives without a key or click the engine saw becomes the engine's focus, so the
  // keys act where focus is.
  function handleFocus(event: FocusEvent<HTMLDivElement>) {
    const item = items.find((candidate) => candidate.getElement() === event.target);
    if (item && !item.isFocused()) {
      item.setFocused();
    }
  }

  const hasNoMatches = search !== null && search.matchKeys.size === 0;
  return (
    <>
      <div
        {...tree.getContainerProps(ariaLabel)}
        role="tree"
        // Rows take focus; the tree itself only by a click between them, never by Tab.
        tabIndex={-1}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        hidden={hasNoMatches}
        className="group/tree flex flex-col"
        onClick={handleClick}
        onKeyDownCapture={handleKeyDownCapture}
        onKeyDown={handleKeyDown}
        onPointerDownCapture={(event) => event.currentTarget.removeAttribute("data-keyboard")}
        onFocus={handleFocus}
      >
        {items.map((item) => {
          const key = item.getId();
          const entry = store.entries.get(key);
          if (!entry) {
            return null;
          }
          return (
            <TreeRow
              key={key}
              item={item}
              title={entry.title}
              ancestorKeys={getAncestorKeys(store, key).toReversed()}
              isDisabled={entry.isDisabled}
              isSelected={key === selectedKey}
              checkedState={isCheckable ? checking.getState(key) : null}
              loadState={loadStates.get(key)}
              isBusy={checking.busyKeys.has(key)}
              showLine={showLine}
              icon={icon?.(entry.node)}
              search={search?.query ?? ""}
              onCheck={() => handleCheck(item)}
              onRetry={() => handleRetry(item)}
            />
          );
        })}
      </div>
      {hasNoMatches && (
        <Empty size="compact">
          <EmptyHeader>
            <EmptyMedia>
              <RiSearchLine aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("tree.noMatches")}</EmptyTitle>
            <EmptyDescription>{t("tree.noMatchesDescription")}</EmptyDescription>
          </EmptyHeader>
          {onClearSearch && (
            <EmptyContent>
              <Button type="button" variant="outline" size="sm" onClick={onClearSearch}>
                {t("tree.clearSearch")}
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}
    </>
  );
}
