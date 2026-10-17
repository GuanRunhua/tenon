import { useCallback, useMemo, useRef, useState } from "react";

import { DEFAULT_TREE_FIELD_NAMES } from "../constants/tenon-tree.constants.ts";
import type {
  TreeEntry,
  TreeFieldNames,
  TreeLoadState,
  TreeStore,
  TreeStoreState,
} from "../types/tenon-tree.types.ts";
import {
  addLoadedChildren,
  createTreeStore,
  getDescendantKeys,
  isUnloaded,
} from "../utils/tree-store.util.ts";

type UseTreeStoreOptions<TNode> = {
  treeData: readonly TNode[];
  fieldNames: TreeFieldNames | undefined;
  loadChildren: ((node: TNode) => Promise<readonly TNode[]>) | undefined;
};

// The tree's node store with lazy loading. Loading stays here rather than in headless-tree's async
// loader, which leaves a rejected branch marked as loading for good (1.8.0): a failure becomes an
// error state that the next expand retries.
export function useTreeStore<TNode extends object>({
  treeData,
  fieldNames,
  loadChildren,
}: UseTreeStoreOptions<TNode>): TreeStoreState<TNode> {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, readonly TNode[]>>(() => new Map());
  const [loadStates, setLoadStates] = useState<ReadonlyMap<string, TreeLoadState>>(() => new Map());
  const pending = useRef(new Map<string, Promise<readonly TNode[] | null>>());
  const canLoad = loadChildren !== undefined;
  const keyField = fieldNames?.key;
  const titleField = fieldNames?.title;
  const childrenField = fieldNames?.children;
  const isLeafField = fieldNames?.isLeaf;
  const disabledField = fieldNames?.disabled;
  const store = useMemo(
    () =>
      createTreeStore(
        treeData,
        {
          key: keyField ?? DEFAULT_TREE_FIELD_NAMES.key,
          title: titleField ?? DEFAULT_TREE_FIELD_NAMES.title,
          children: childrenField ?? DEFAULT_TREE_FIELD_NAMES.children,
          isLeaf: isLeafField ?? DEFAULT_TREE_FIELD_NAMES.isLeaf,
          disabled: disabledField ?? DEFAULT_TREE_FIELD_NAMES.disabled,
        },
        loaded,
        canLoad,
      ),
    [treeData, keyField, titleField, childrenField, isLeafField, disabledField, loaded, canLoad],
  );

  // Reads one lazy node's children; resolves to null when the read fails. Concurrent requests for
  // the same node share one read.
  const loadEntry = useCallback(
    (entry: TreeEntry<TNode>) => {
      const running = pending.current.get(entry.key);
      if (running) {
        return running;
      }
      if (!loadChildren || entry.childKeys !== null) {
        return Promise.resolve(null);
      }
      const { key } = entry;
      setLoadStates((current) => new Map(current).set(key, "loading"));
      const read = loadChildren(entry.node)
        .then(
          (children) => {
            setLoaded((current) => new Map(current).set(key, children));
            setLoadStates((current) => {
              const next = new Map(current);
              next.delete(key);
              return next;
            });
            return children;
          },
          () => {
            setLoadStates((current) => new Map(current).set(key, "error"));
            return null;
          },
        )
        .finally(() => pending.current.delete(key));
      pending.current.set(key, read);
      return read;
    },
    [loadChildren],
  );

  // Loads every unloaded node in a branch, level by level, and returns the store with them, or
  // null when a read fails. The `child` strategy needs the whole branch before it reports leaves.
  const loadBranch = useCallback(
    async (startStore: TreeStore<TNode>, key: string) => {
      let current = startStore;
      for (;;) {
        const unloaded = [key, ...getDescendantKeys(current, key)].flatMap((branchKey) => {
          const entry = current.entries.get(branchKey);
          return entry && isUnloaded(current, branchKey) ? [entry] : [];
        });
        if (unloaded.length === 0) {
          return current;
        }
        const results = await Promise.all(unloaded.map(loadEntry));
        for (const [index, children] of results.entries()) {
          const entry = unloaded[index];
          if (!children || !entry) {
            return null;
          }
          current = addLoadedChildren(current, entry.key, children);
        }
      }
    },
    [loadEntry],
  );

  return { store, loadStates, loadEntry, loadBranch };
}
