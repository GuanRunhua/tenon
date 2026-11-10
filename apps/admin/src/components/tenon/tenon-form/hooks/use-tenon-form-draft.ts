import { useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import { useTenonFormScope } from "./use-tenon-form-scope.ts";
import type {
  FieldDraftProbe,
  FormDraftRegistration,
  TenonFormScope,
} from "./use-tenon-form-scope.ts";

type DraftField = { name: string; store: object; form: { store: object } };
// A binding owns mutable callbacks and registration behind methods, rather than mutating hook values.
function createDraftBinding(
  field: Pick<DraftField, "store" | "name">,
  register: TenonFormScope["registerDraft"],
) {
  let probe: FieldDraftProbe | undefined;
  let registration: FormDraftRegistration | undefined;
  return {
    store: field.store,
    name: field.name,
    update: (next: FieldDraftProbe) => {
      probe = next;
    },
    mount: () => {
      const current = register(field.name, {
        hasDraft: () => probe?.hasDraft() ?? false,
        reportDraft: () => probe?.reportDraft(),
        getError: () => probe?.getError?.(),
      });
      registration = current;
      return () => {
        registration = undefined;
        current.unregister();
      };
    },
    notify: () => registration?.notify(),
  };
}

// Keep lifetime on the native binding; metadata renders refresh only deferred probe callbacks.
export function useTenonFormDraft(field: DraftField, probe: FieldDraftProbe): () => void {
  const { registerDraft } = useTenonFormScope(field.form.store);
  const binding = useMemo(
    () => createDraftBinding({ store: field.store, name: field.name }, registerDraft),
    [field.store, field.name, registerDraft],
  );
  useLayoutEffect(() => binding.update(probe));
  useLayoutEffect(() => binding.mount(), [binding]);
  return useCallback(() => binding.notify(), [binding]);
}

// Whether any mounted control holds a draft. A revision re-renders the caller and the probes are
// asked at render, once their sources hold the current draft (a notification can precede that);
// React Compiler would cache the answer, so this hook stays uncompiled and returns a plain value.
export function useTenonFormHasDraft(store: object): boolean {
  "use no memo";
  useTenonFormDraftRevision(store);
  return useTenonFormScope(store).hasAnyDraft();
}

// Workflows that act in effects subscribe to revisions, then reread native equality and current
// probes themselves.
export function useTenonFormDraftRevision(store: object): number {
  const scope = useTenonFormScope(store);
  return useSyncExternalStore(
    scope.subscribeDrafts,
    scope.getDraftRevision,
    scope.getDraftRevision,
  );
}
