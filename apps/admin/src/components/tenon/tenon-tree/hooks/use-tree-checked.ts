import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";

import type {
  TreeCheckedStrategy,
  TreeEntry,
  TreeLoadState,
  TreeStore,
} from "../types/tenon-tree.types.ts";
import {
  getCheckedState,
  getPartiallyCheckedKeys,
  normalizeCheckedKeys,
  resolveCheckedValue,
  toggleCheckedKeys,
} from "../utils/tree-checked.util.ts";
import { getDescendantKeys, isSameKeys, isUnloaded } from "../utils/tree-store.util.ts";

type UseTreeCheckedOptions<TNode> = {
  isCheckable: boolean;
  isStrict: boolean;
  strategy: TreeCheckedStrategy;
  checkedKeys: readonly string[] | undefined;
  onCheckedKeysChange: ((keys: string[]) => void) | undefined;
  store: TreeStore<TNode>;
  loadStates: ReadonlyMap<string, TreeLoadState>;
  loadEntry: (entry: TreeEntry<TNode>) => Promise<readonly TNode[] | null>;
  loadBranch: (store: TreeStore<TNode>, key: string) => Promise<TreeStore<TNode> | null>;
};

const NO_KEYS: readonly string[] = [];

// Checkbox state for the reported value, controlled or not. The value maps to the full checked
// set for display and back through the strategy on every change; with `child`, checking a branch
// that has unloaded nodes loads them first, and a value naming unloaded nodes loads them so their
// lowest checked nodes are known.
export function useTreeChecked<TNode>({
  isCheckable,
  isStrict,
  strategy,
  checkedKeys,
  onCheckedKeysChange,
  store,
  loadStates,
  loadEntry,
  loadBranch,
}: UseTreeCheckedOptions<TNode>) {
  const [ownKeys, setOwnKeys] = useState(NO_KEYS);
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set());
  const value = checkedKeys ?? ownKeys;
  const checked = useMemo(
    () => normalizeCheckedKeys(store, value, isStrict),
    [store, value, isStrict],
  );
  const checkedSet = useMemo(() => new Set(checked), [checked]);
  const partialSet = useMemo(
    () => (isStrict ? new Set<string>() : getPartiallyCheckedKeys(store, checkedSet)),
    [store, checkedSet, isStrict],
  );
  // The current options for work that resumes after a load.
  const latest = useRef({ value, isStrict, strategy, checkedKeys, onCheckedKeysChange });
  useLayoutEffect(() => {
    latest.current = { value, isStrict, strategy, checkedKeys, onCheckedKeysChange };
  });
  const isLoadingLeaves = isCheckable && !isStrict && strategy === "child";
  // Branches whose `child` check waits for a failed read to succeed.
  const pendingChecks = useRef(new Set<string>());

  // Reports the value for a new checked set, unless it is the value already held.
  function report(storeUsed: TreeStore<TNode>, nextChecked: readonly string[]) {
    const options = latest.current;
    const next = resolveCheckedValue(storeUsed, nextChecked, options.strategy, options.isStrict);
    if (isSameKeys(next, options.value)) {
      return;
    }
    if (options.checkedKeys === undefined) {
      setOwnKeys(next);
    }
    options.onCheckedKeysChange?.(next);
  }

  // Toggles one node's check; an indeterminate node becomes checked.
  async function toggle(key: string) {
    const entry = store.entries.get(key);
    if (!isCheckable || !entry || entry.isDisabled || busyKeys.has(key)) {
      return;
    }
    const isChecking = !checkedSet.has(key);
    const hasUnloaded = [key, ...getDescendantKeys(store, key)].some((branchKey) =>
      isUnloaded(store, branchKey),
    );
    if (isChecking && isLoadingLeaves && hasUnloaded) {
      await checkBranch(store, key);
      return;
    }
    report(store, toggleCheckedKeys(store, checked, key, isChecking, isStrict));
  }

  // Loads a branch's unloaded nodes, then checks it. A failed read leaves the check pending until
  // a later load, such as the row's Retry, completes the branch.
  async function checkBranch(startStore: TreeStore<TNode>, key: string) {
    pendingChecks.current.delete(key);
    setBusyKeys((current) => new Set(current).add(key));
    const loadedStore = await loadBranch(startStore, key);
    setBusyKeys((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    if (!loadedStore) {
      pendingChecks.current.add(key);
      return;
    }
    const options = latest.current;
    const current = normalizeCheckedKeys(loadedStore, options.value, options.isStrict);
    report(loadedStore, toggleCheckedKeys(loadedStore, current, key, true, options.isStrict));
  }

  // A pending check resumes once no read in its branch is failed or running, as after a
  // successful Retry; it is dropped when its node goes or the value no longer loads leaves.
  const resumePendingChecks = useEffectEvent((nextStore: TreeStore<TNode>) => {
    for (const key of pendingChecks.current) {
      const branchKeys = [key, ...getDescendantKeys(nextStore, key)];
      if (!isLoadingLeaves || !nextStore.entries.has(key)) {
        pendingChecks.current.delete(key);
      } else if (!branchKeys.some((branchKey) => loadStates.has(branchKey))) {
        void checkBranch(nextStore, key);
      }
    }
  });

  // Children that arrive after their parent was checked inherit the check, which changes the
  // `all` and `child` values; only a store change reports this, so a page's own value is never
  // rewritten on mount.
  const reportLoadedChildren = useEffectEvent((nextStore: TreeStore<TNode>) => {
    if (isCheckable && !isStrict) {
      report(nextStore, normalizeCheckedKeys(nextStore, value, false));
    }
  });
  const reportedStore = useRef(store);
  useEffect(() => {
    if (reportedStore.current !== store) {
      reportedStore.current = store;
      reportLoadedChildren(store);
      resumePendingChecks(store);
    }
  }, [store]);

  const loadValueLeaves = useEffectEvent(() => {
    for (const key of checked) {
      const entry = store.entries.get(key);
      if (entry && isUnloaded(store, key) && !loadStates.has(key)) {
        void loadEntry(entry);
      }
    }
  });
  useEffect(() => {
    if (isLoadingLeaves) {
      loadValueLeaves();
    }
  }, [isLoadingLeaves, checked, store]);

  return {
    busyKeys,
    toggle,
    getState: (key: string) => getCheckedState(key, checkedSet, partialSet),
  };
}
