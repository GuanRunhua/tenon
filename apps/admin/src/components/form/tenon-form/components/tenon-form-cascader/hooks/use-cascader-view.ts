import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import { useTenonFormScope } from "../../../hooks/use-tenon-form-scope.ts";
import { createFieldRetirement } from "../../../utils/field-retirement.util.ts";
import { repairCascaderBrowsePath } from "../utils/cascader-core.util.ts";
import type { CascaderIndex, CascaderPrimitive } from "../utils/cascader-core.util.ts";

export type CascaderViewBinding = {
  name: string;
  store: { get: () => { value: unknown; meta: { isTouched: boolean } } };
  form: { store: { subscribe: (listener: () => void) => { unsubscribe: () => void } } };
};
type View = {
  panel: "selection" | "overflow" | null;
  query: string;
  browse: readonly CascaderPrimitive[];
  keyboard: boolean;
};
// Only ephemeral navigation is stored here; canonical selections always come from the native field.
function createView(store: object, name: string) {
  let view: View = { panel: null, query: "", browse: [], keyboard: false };
  let flags = "";
  let search = true;
  let binding: CascaderViewBinding | undefined;
  const fieldRetirement = createFieldRetirement();
  const listeners = new Set<() => void>();
  function set(next: View) {
    if (
      next.panel === view.panel &&
      next.query === view.query &&
      next.keyboard === view.keyboard &&
      next.browse.length === view.browse.length &&
      next.browse.every((v, i) => v === view.browse[i])
    ) {
      return;
    }
    view = next;
    for (const listener of listeners) {
      listener();
    }
  }
  function observe() {
    const current = binding?.store.get();
    if (current && fieldRetirement.observe(current.value, current.meta.isTouched)) {
      set({ panel: null, query: "", browse: [], keyboard: false });
    }
  }
  return {
    bind(next: CascaderViewBinding | undefined) {
      binding = next?.name === name && next.form.store === store ? next : undefined;
      observe();
    },
    observe,
    markOwn: fieldRetirement.markOwn,
    getSnapshot: () => view,
    subscribe(this: void, listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset(this: void) {
      set({ panel: null, query: "", browse: [], keyboard: false });
    },
    update(index: CascaderIndex, nextFlags: string, showSearch: boolean) {
      const changed = flags !== "" && flags !== nextFlags;
      flags = nextFlags;
      search = showSearch;
      set({
        ...view,
        panel: changed ? null : view.panel,
        query: changed || !search ? "" : view.query,
        browse: repairCascaderBrowsePath(index, view.browse),
      });
    },
    open(panel: "selection" | "overflow", keyboard = false, browse?: readonly CascaderPrimitive[]) {
      set({ ...view, panel, keyboard, query: "", browse: browse ?? view.browse });
    },
    close() {
      set({ ...view, panel: null, query: "" });
    },
    query(query: string) {
      set({ ...view, query: search ? query : "" });
    },
    browse(path: readonly CascaderPrimitive[]) {
      set({ ...view, browse: path });
    },
  };
}

// Keep actual binding/store lifetime separate from the React extended field's render snapshots.
export function useCascaderView({
  store,
  name,
  field,
  index,
  readOnly,
  disabled,
  showSearch,
}: {
  store: object;
  name: string;
  field?: CascaderViewBinding;
  index: CascaderIndex;
  readOnly: boolean;
  disabled: boolean;
  showSearch: boolean;
}) {
  const { registerReset } = useTenonFormScope(store);
  const owner = useMemo(() => createView(store, name), [store, name]);
  useLayoutEffect(() => {
    const subscription = field?.form.store.subscribe(owner.observe);
    return () => subscription?.unsubscribe();
  }, [owner, field?.form.store]);
  useLayoutEffect(() => owner.bind(field));
  const view = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getSnapshot);
  useLayoutEffect(() => registerReset(owner.reset), [registerReset, owner]);
  useLayoutEffect(() => owner.update(index, `${readOnly}:${disabled}`, showSearch));
  return { owner, view };
}
