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

// Workflows subscribe to revisions, then reread native equality and current probes themselves.
export function useTenonFormDraftRevision(store: object): number {
  const scope = useTenonFormScope(store);
  return useSyncExternalStore(
    scope.subscribeDrafts,
    scope.getDraftRevision,
    scope.getDraftRevision,
  );
}
