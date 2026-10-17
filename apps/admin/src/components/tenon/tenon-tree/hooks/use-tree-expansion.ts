import { useMemo, useState } from "react";

import type { TreeLoadState, TreeSearch, TreeStore } from "../types/tenon-tree.types.ts";
import { isFolder, isUnloaded } from "../utils/tree-store.util.ts";

type UseTreeExpansionOptions<TNode> = {
  store: TreeStore<TNode>;
  search: TreeSearch | null;
  loadStates: ReadonlyMap<string, TreeLoadState>;
  expandedKeys: readonly string[] | undefined;
  defaultExpandedKeys: readonly string[] | undefined;
  onExpandedKeysChange: ((keys: string[]) => void) | undefined;
  onExpandUnloaded: (key: string) => void;
};

const NO_KEYS: readonly string[] = [];

// Expansion, controlled or not, plus a separate expansion while a search filters the tree: it
// starts from the matches' ancestors, resets when the query changes, and is dropped with the
// search, so clearing a search restores the tree as it was.
export function useTreeExpansion<TNode>({
  store,
  search,
  loadStates,
  expandedKeys,
  defaultExpandedKeys,
  onExpandedKeysChange,
  onExpandUnloaded,
}: UseTreeExpansionOptions<TNode>) {
  const [ownKeys, setOwnKeys] = useState(defaultExpandedKeys ?? NO_KEYS);
  const [searchKeys, setSearchKeys] = useState<{ query: string; keys: readonly string[] } | null>(
    null,
  );
  let keys = expandedKeys ?? ownKeys;
  if (search) {
    keys = searchKeys?.query === search.query ? searchKeys.keys : search.expandedKeys;
  }
  // What the engine shows as expanded: folders the store holds, visible in the search, and not
  // failed to load, so a failed branch shows collapsed and the next expand retries it. A new
  // array on every store or search change also makes headless-tree rebuild its rows during
  // render (its setConfig rebuilds when `expandedItems` changes identity).
  const shownKeys = useMemo(
    () =>
      keys.filter(
        (key) =>
          isFolder(store, key) &&
          loadStates.get(key) !== "error" &&
          (!search || search.visibleKeys.has(key)),
      ),
    [keys, store, search, loadStates],
  );

  // Applies the engine's next expanded list. Keys it never showed (hidden by the search, failed or
  // not loaded yet) stay as they were; a newly expanded unloaded node starts loading.
  function setExpandedKeys(nextShownKeys: readonly string[]) {
    const shown = new Set(shownKeys);
    const nextShown = new Set(nextShownKeys);
    for (const key of nextShownKeys) {
      if (!shown.has(key) && isUnloaded(store, key)) {
        onExpandUnloaded(key);
      }
    }
    const next = [
      ...nextShownKeys,
      ...keys.filter((key) => !shown.has(key) && !nextShown.has(key)),
    ];
    if (search) {
      setSearchKeys({ query: search.query, keys: next });
      return;
    }
    if (expandedKeys === undefined) {
      setOwnKeys(next);
    }
    onExpandedKeysChange?.(next);
  }

  return { shownKeys, setExpandedKeys };
}
