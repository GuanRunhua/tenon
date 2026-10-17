import type { ReactNode } from "react";

// Node property names TenonTree reads; each omitted name keeps its default (`key`, `title`,
// `children`, `isLeaf`, `disabled`). Keys are strings, or numbers that the tree stringifies.
export type TreeFieldNames = {
  key?: string;
  title?: string;
  children?: string;
  isLeaf?: string;
  disabled?: string;
};

// What a checkbox tree reports: every checked node, fully checked parents in place of their
// branches, or the lowest checked nodes.
export type TreeCheckedStrategy = "all" | "parent" | "child";

export type TreeCheckedState = "checked" | "indeterminate" | "unchecked";

// A lazily loaded node's children read: in flight, or failed and waiting for a retry.
export type TreeLoadState = "loading" | "error";

// The nodes, which TenonTree and TenonTreeSelect read into their own store.
export type TenonTreeDataProps<TNode> = {
  // Keep the array's identity while its content is unchanged (state, a memo or a constant): a
  // new array rebuilds the tree, as TanStack Table's `data` does.
  treeData: readonly TNode[];
  fieldNames?: TreeFieldNames;
  // Reads the children of a node marked `isLeaf: false` that has no children array.
  loadChildren?: (node: TNode) => Promise<readonly TNode[]>;
};

// How the tree shows its store: expansion, search and row decorations.
export type TenonTreeViewProps<TNode> = {
  expandedKeys?: readonly string[];
  defaultExpandedKeys?: readonly string[];
  onExpandedKeysChange?: (keys: string[]) => void;
  // Shows only the nodes whose title contains it, with their ancestors and branches.
  searchValue?: string;
  // Offered as the no-match state's action.
  onClearSearch?: () => void;
  showLine?: boolean;
  icon?: (node: TNode) => ReactNode;
  "aria-label"?: string;
  "aria-labelledby"?: string;
};

// Single selection. `leafOnly` makes parents unselectable: their row click and Enter expand them.
// `onSelectedKeyChange` runs whenever a row is chosen, including the selected one.
export type TenonTreeSingleProps<TNode> = {
  checkable?: false;
  leafOnly?: boolean;
  selectedKey?: string | null;
  onSelectedKeyChange?: (key: string, node: TNode) => void;
};

// Checkboxes. `checkStrictly` checks exactly the clicked node and reports the checked nodes as
// they are, so `checkedStrategy` does not apply.
export type TenonTreeCheckProps = {
  checkable: true;
  checkStrictly?: boolean;
  checkedStrategy?: TreeCheckedStrategy;
  checkedKeys?: readonly string[];
  onCheckedKeysChange?: (keys: string[]) => void;
};

export type TenonTreeProps<TNode> = TenonTreeDataProps<TNode> &
  TenonTreeViewProps<TNode> &
  (TenonTreeSingleProps<TNode> | TenonTreeCheckProps);

// One node in the tree's own store. `childKeys` is null while a lazy node's children are unknown.
export type TreeEntry<TNode> = {
  key: string;
  parentKey: string | null;
  node: TNode;
  title: string;
  isDisabled: boolean;
  childKeys: readonly string[] | null;
};

// The tree's nodes by key, the top-level keys in order, and what building it read from the nodes,
// so lazily loaded children attach the same way.
export type TreeStore<TNode> = {
  rootKeys: readonly string[];
  entries: ReadonlyMap<string, TreeEntry<TNode>>;
  fields: Required<TreeFieldNames>;
  canLoad: boolean;
};

// The store with its lazy loading, which a tree view reads and a TreeSelect shares between its
// field and its popup tree.
export type TreeStoreState<TNode> = {
  store: TreeStore<TNode>;
  loadStates: ReadonlyMap<string, TreeLoadState>;
  // Reads one lazy node's children; null when the read fails.
  loadEntry: (entry: TreeEntry<TNode>) => Promise<readonly TNode[] | null>;
  // Loads a whole branch and returns the store with it; null when a read fails.
  loadBranch: (store: TreeStore<TNode>, key: string) => Promise<TreeStore<TNode> | null>;
};

// Moves focus into a rendered tree from outside it, such as a popup's search.
export type TreeViewHandle = {
  // Focuses the preferred row when it shows (and matches a search), else the first match or row;
  // false when the tree has no rows.
  focusRow: (preferredKey: string | undefined) => boolean;
};

// The nodes a search keeps: matches, their ancestors (expanded at first) and every node below a
// match, which stays collapsed until opened.
export type TreeSearch = {
  query: string;
  matchKeys: ReadonlySet<string>;
  visibleKeys: ReadonlySet<string>;
  expandedKeys: readonly string[];
};
