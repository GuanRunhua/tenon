import type { TreeEntry, TreeFieldNames, TreeStore } from "../types/tenon-tree.types.ts";

// Nested nodes come from the page's `treeData`, whose contract is that children are nodes too.
function isNode<TNode extends object>(value: unknown): value is TNode {
  return typeof value === "object" && value !== null;
}

function readKey(node: object, field: string) {
  const value: unknown = Reflect.get(node, field);
  if (typeof value === "string") {
    return value;
  }
  return typeof value === "number" && Number.isFinite(value) ? String(value) : undefined;
}

function readTitle(node: object, field: string) {
  const value: unknown = Reflect.get(node, field);
  if (typeof value === "string") {
    return value;
  }
  return typeof value === "number" ? String(value) : "";
}

// Adds `nodes` under `parentKey` (null for the top level) and returns their keys. A node without
// a usable key, or with a key already in the store, is skipped with its branch: a key addresses
// exactly one node. A node marked `isLeaf: false` without children waits for `loadChildren`.
function attachNodes<TNode extends object>(
  entries: Map<string, TreeEntry<TNode>>,
  store: Pick<TreeStore<TNode>, "fields" | "canLoad">,
  parentKey: string | null,
  nodes: readonly unknown[],
  loaded: ReadonlyMap<string, readonly TNode[]>,
) {
  const { fields } = store;
  const keys: string[] = [];
  for (const node of nodes) {
    if (!isNode<TNode>(node)) {
      continue;
    }
    const key = readKey(node, fields.key);
    if (key === undefined || entries.has(key)) {
      continue;
    }
    const children: unknown = Reflect.get(node, fields.children);
    const isLazy =
      store.canLoad && !Array.isArray(children) && Reflect.get(node, fields.isLeaf) === false;
    const entry: TreeEntry<TNode> = {
      key,
      parentKey,
      node,
      title: readTitle(node, fields.title),
      isDisabled: Reflect.get(node, fields.disabled) === true,
      childKeys: isLazy ? null : [],
    };
    entries.set(key, entry);
    keys.push(key);
    const loadedChildren = loaded.get(key);
    if (Array.isArray(children)) {
      entry.childKeys = attachNodes(entries, store, key, children, loaded);
    } else if (isLazy && loadedChildren) {
      entry.childKeys = attachNodes(entries, store, key, loadedChildren, loaded);
    }
  }
  return keys;
}

// The tree's own store from the page's nested nodes plus the children loaded so far, keyed by the
// node they belong to; a node whose `treeData` already carries children ignores loaded ones.
export function createTreeStore<TNode extends object>(
  treeData: readonly TNode[],
  fields: Required<TreeFieldNames>,
  loaded: ReadonlyMap<string, readonly TNode[]>,
  canLoad: boolean,
): TreeStore<TNode> {
  const entries = new Map<string, TreeEntry<TNode>>();
  const rootKeys = attachNodes(entries, { fields, canLoad }, null, treeData, loaded);
  return { rootKeys, entries, fields, canLoad };
}

// The store after a lazy node's children arrive, for work that cannot wait for the next render.
export function addLoadedChildren<TNode extends object>(
  store: TreeStore<TNode>,
  key: string,
  children: readonly TNode[],
): TreeStore<TNode> {
  const entry = store.entries.get(key);
  if (!entry || entry.childKeys !== null) {
    return store;
  }
  const entries = new Map(store.entries);
  const childKeys = attachNodes(entries, store, key, children, new Map());
  entries.set(key, { ...entry, childKeys });
  return { ...store, entries };
}

// Child keys of a node, or of the top level for null; unknown and unloaded nodes have none.
export function getChildKeys<TNode>(store: TreeStore<TNode>, key: string | null) {
  return key === null ? store.rootKeys : (store.entries.get(key)?.childKeys ?? []);
}

export function isUnloaded<TNode>(store: TreeStore<TNode>, key: string) {
  return store.entries.get(key)?.childKeys === null;
}

// Folders have children or may load some.
export function isFolder<TNode>(store: TreeStore<TNode>, key: string) {
  const childKeys = store.entries.get(key)?.childKeys;
  return childKeys === null || (childKeys !== undefined && childKeys.length > 0);
}

// Ancestors from the parent up to the top level.
export function getAncestorKeys<TNode>(store: TreeStore<TNode>, key: string) {
  const keys: string[] = [];
  for (
    let parentKey = store.entries.get(key)?.parentKey ?? null;
    parentKey !== null;
    parentKey = store.entries.get(parentKey)?.parentKey ?? null
  ) {
    keys.push(parentKey);
  }
  return keys;
}

// Loaded descendants in tree order; null lists every node.
export function getDescendantKeys<TNode>(store: TreeStore<TNode>, key: string | null) {
  const keys: string[] = [];
  const visit = (parentKey: string | null) => {
    for (const childKey of getChildKeys(store, parentKey)) {
      keys.push(childKey);
      visit(childKey);
    }
  };
  visit(key);
  return keys;
}

// Keys in tree order, without duplicates; keys the store does not hold yet (a value naming nodes
// that have not loaded) follow in their given order.
export function sortKeysInTreeOrder<TNode>(store: TreeStore<TNode>, keys: Iterable<string>) {
  const keySet = new Set(keys);
  const sorted = getDescendantKeys(store, null).filter((key) => keySet.has(key));
  for (const key of keySet) {
    if (!store.entries.has(key)) {
      sorted.push(key);
    }
  }
  return sorted;
}

export function isSameKeys(first: readonly string[], second: readonly string[]) {
  return first.length === second.length && first.every((key, index) => key === second[index]);
}
