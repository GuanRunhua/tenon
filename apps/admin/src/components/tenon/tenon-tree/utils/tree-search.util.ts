import type { TreeSearch, TreeStore } from "../types/tenon-tree.types.ts";
import { getAncestorKeys, getDescendantKeys, sortKeysInTreeOrder } from "./tree-store.util.ts";

// Filters the loaded nodes by a case-insensitive title match. A match keeps its ancestors, which
// start expanded, and its whole branch, which starts collapsed. Unloaded branches are not searched
// until they load. An empty search returns null: the tree shows everything.
export function searchTree<TNode>(store: TreeStore<TNode>, searchValue: string): TreeSearch | null {
  const query = searchValue.trim();
  if (!query) {
    return null;
  }
  const needle = query.toLowerCase();
  const matchKeys = new Set<string>();
  const visibleKeys = new Set<string>();
  const expandedKeys = new Set<string>();
  for (const [key, entry] of store.entries) {
    if (!entry.title.toLowerCase().includes(needle)) {
      continue;
    }
    matchKeys.add(key);
    visibleKeys.add(key);
    for (const descendantKey of getDescendantKeys(store, key)) {
      visibleKeys.add(descendantKey);
    }
    for (const ancestorKey of getAncestorKeys(store, key)) {
      visibleKeys.add(ancestorKey);
      expandedKeys.add(ancestorKey);
    }
  }
  return {
    query,
    matchKeys,
    visibleKeys,
    expandedKeys: sortKeysInTreeOrder(store, expandedKeys),
  };
}

// WAI-ARIA APG type-ahead over the visible names, given the keys typed in quick succession. One
// key, or the same key typed again, moves to the next name starting with it, wrapping around;
// different keys match their joined text from the current name. Returns -1 when nothing matches.
export function findTypeaheadIndex(
  names: readonly string[],
  currentIndex: number,
  typedKeys: readonly string[],
) {
  const first = typedKeys[0]?.toLowerCase();
  if (first === undefined || names.length === 0) {
    return -1;
  }
  const isRepeated = typedKeys.every((key) => key.toLowerCase() === first);
  const term = isRepeated ? first : typedKeys.join("").toLowerCase();
  const start = isRepeated ? currentIndex + 1 : Math.max(currentIndex, 0);
  for (let step = 0; step < names.length; step += 1) {
    const index = (start + step) % names.length;
    if (names[index]?.toLowerCase().startsWith(term)) {
      return index;
    }
  }
  return -1;
}
