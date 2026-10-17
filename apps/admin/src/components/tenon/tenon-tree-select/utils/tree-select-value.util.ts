import type {
  TreeCheckedStrategy,
  TreeStore,
} from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";
import {
  normalizeCheckedKeys,
  resolveCheckedValue,
  toggleCheckedKeys,
} from "#/components/tenon/tenon-tree/utils/tree-checked.util.ts";
import { getAncestorKeys } from "#/components/tenon/tenon-tree/utils/tree-store.util.ts";

// A selected node's path from the top level down to the node itself. A key the store does not
// hold, such as one below a branch that has not loaded, shows as the key.
export function getNodePath<TNode>(store: TreeStore<TNode>, key: string) {
  return [...getAncestorKeys(store, key).toReversed(), key].map((pathKey) => ({
    key: pathKey,
    title: store.entries.get(pathKey)?.title ?? pathKey,
  }));
}

// The multiple value after removing one of its keys, as unchecking that node in the tree would
// leave it: with cascade its branch and any ancestor it completed go too. A key the tree cannot
// uncheck, unknown to the store or disabled, leaves the value on its own.
export function removeCheckedValue<TNode>(
  store: TreeStore<TNode>,
  value: readonly string[],
  key: string,
  strategy: TreeCheckedStrategy,
  isStrict: boolean,
) {
  const entry = store.entries.get(key);
  if (!entry || entry.isDisabled) {
    return value.filter((valueKey) => valueKey !== key);
  }
  const checked = toggleCheckedKeys(
    store,
    normalizeCheckedKeys(store, value, isStrict),
    key,
    false,
    isStrict,
  );
  return resolveCheckedValue(store, checked, strategy, isStrict);
}
