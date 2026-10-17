import type { TreeFieldNames } from "../types/tenon-tree.types.ts";

// The engine's invisible root item. The NUL character keeps it apart from any business key.
export const TREE_ROOT_KEY = "\u0000tenon-tree-root";

export const DEFAULT_TREE_FIELD_NAMES = {
  key: "key",
  title: "title",
  children: "children",
  isLeaf: "isLeaf",
  disabled: "disabled",
} satisfies Required<TreeFieldNames>;

// Characters typed within this gap build one type-ahead search (WAI-ARIA APG tree view).
export const TYPEAHEAD_RESET_MS = 500;
