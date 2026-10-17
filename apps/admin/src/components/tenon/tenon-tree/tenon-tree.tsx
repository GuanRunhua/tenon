import { useMemo } from "react";

import { TreeView } from "./components/tree-view/tree-view.tsx";
import { useTreeStore } from "./hooks/use-tree-store.ts";
import type { TenonTreeProps } from "./types/tenon-tree.types.ts";
import { searchTree } from "./utils/tree-search.util.ts";

// A hierarchy for display and choice on headless-tree: single selection or cascading checkboxes,
// lazy children, search that keeps matches with their ancestors, disabled nodes and the WAI-ARIA
// tree keys (arrows, Home/End, type-ahead, `*`, Enter/Space). Row clicks follow the mode: a
// checkbox tree's parent row expands and its leaf row checks; a single tree's row selects, unless
// `leafOnly` makes a parent's row expand. The chevron always expands.
export function TenonTree<TNode extends object>(props: TenonTreeProps<TNode>) {
  const treeStore = useTreeStore({
    treeData: props.treeData,
    fieldNames: props.fieldNames,
    loadChildren: props.loadChildren,
  });
  const { store } = treeStore;
  const searchValue = props.searchValue ?? "";
  const search = useMemo(() => searchTree(store, searchValue), [store, searchValue]);
  return <TreeView {...props} treeStore={treeStore} search={search} />;
}
