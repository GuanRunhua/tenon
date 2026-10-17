import type {
  TreeCheckedState,
  TreeCheckedStrategy,
  TreeStore,
} from "../types/tenon-tree.types.ts";
import {
  getAncestorKeys,
  getChildKeys,
  getDescendantKeys,
  sortKeysInTreeOrder,
} from "./tree-store.util.ts";

// The tree keeps every checked node as one set (its canonical state) and derives the reported
// value from it, so a value never holds duplicates; headless-tree 1.8.0's own list repeats a leaf
// checked before its parent.

// The nodes a check cascades to: enabled descendants, skipping a disabled node's whole branch.
function getCascadeKeys<TNode>(store: TreeStore<TNode>, key: string) {
  const keys: string[] = [];
  const visit = (parentKey: string) => {
    for (const childKey of getChildKeys(store, parentKey)) {
      if (store.entries.get(childKey)?.isDisabled) {
        continue;
      }
      keys.push(childKey);
      visit(childKey);
    }
  };
  visit(key);
  return keys;
}

// An enabled folder is checked exactly when all its enabled children are; a folder whose
// children are unknown or all disabled keeps its own state.
function settleFolder<TNode>(store: TreeStore<TNode>, checked: Set<string>, key: string) {
  const entry = store.entries.get(key);
  if (!entry || entry.isDisabled || !entry.childKeys) {
    return;
  }
  const enabledKeys = entry.childKeys.filter(
    (childKey) => !store.entries.get(childKey)?.isDisabled,
  );
  if (enabledKeys.length === 0) {
    return;
  }
  if (enabledKeys.every((childKey) => checked.has(childKey))) {
    checked.add(key);
  } else {
    checked.delete(key);
  }
}

// Checks or unchecks one node. With cascade, its enabled branch follows and its ancestors settle;
// strictly, only the node changes. A disabled or unknown node leaves the state as it is.
export function toggleCheckedKeys<TNode>(
  store: TreeStore<TNode>,
  checkedKeys: readonly string[],
  key: string,
  isChecked: boolean,
  isStrict: boolean,
) {
  const entry = store.entries.get(key);
  if (!entry || entry.isDisabled) {
    return sortKeysInTreeOrder(store, checkedKeys);
  }
  const checked = new Set(checkedKeys);
  for (const target of isStrict ? [key] : [key, ...getCascadeKeys(store, key)]) {
    if (isChecked) {
      checked.add(target);
    } else {
      checked.delete(target);
    }
  }
  if (!isStrict) {
    for (const ancestorKey of getAncestorKeys(store, key)) {
      settleFolder(store, checked, ancestorKey);
    }
  }
  return sortKeysInTreeOrder(store, checked);
}

// The canonical state for a reported value: a checked node checks its enabled branch, including
// children loaded after it, then every folder settles from the bottom up.
export function normalizeCheckedKeys<TNode>(
  store: TreeStore<TNode>,
  keys: readonly string[],
  isStrict: boolean,
) {
  const checked = new Set(keys);
  if (!isStrict) {
    const ordered = getDescendantKeys(store, null);
    for (const key of ordered) {
      if (checked.has(key) && !store.entries.get(key)?.isDisabled) {
        for (const target of getCascadeKeys(store, key)) {
          checked.add(target);
        }
      }
    }
    for (const key of ordered.toReversed()) {
      settleFolder(store, checked, key);
    }
  }
  return sortKeysInTreeOrder(store, checked);
}

// Ancestors of checked nodes, which show as indeterminate unless checked themselves.
export function getPartiallyCheckedKeys<TNode>(
  store: TreeStore<TNode>,
  checked: ReadonlySet<string>,
) {
  const partial = new Set<string>();
  for (const key of checked) {
    for (const ancestorKey of getAncestorKeys(store, key)) {
      if (partial.has(ancestorKey)) {
        break;
      }
      partial.add(ancestorKey);
    }
  }
  return partial;
}

export function getCheckedState(
  key: string,
  checked: ReadonlySet<string>,
  partial: ReadonlySet<string>,
): TreeCheckedState {
  if (checked.has(key)) {
    return "checked";
  }
  return partial.has(key) ? "indeterminate" : "unchecked";
}

// The value a page receives: `all` every checked node; `parent` checked nodes whose parent is not
// checked, so a fully checked parent stands for its branch, including children loaded later;
// `child` checked nodes without a checked child. Strict checking reports the checked nodes as is.
export function resolveCheckedValue<TNode>(
  store: TreeStore<TNode>,
  checkedKeys: readonly string[],
  strategy: TreeCheckedStrategy,
  isStrict: boolean,
) {
  const ordered = sortKeysInTreeOrder(store, checkedKeys);
  if (isStrict || strategy === "all") {
    return ordered;
  }
  const checked = new Set(ordered);
  if (strategy === "parent") {
    return ordered.filter((key) => {
      const parentKey = store.entries.get(key)?.parentKey ?? null;
      return parentKey === null || !checked.has(parentKey);
    });
  }
  return ordered.filter(
    (key) => !getChildKeys(store, key).some((childKey) => checked.has(childKey)),
  );
}
