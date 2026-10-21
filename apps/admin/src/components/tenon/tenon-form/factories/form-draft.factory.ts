import type { FieldDraftProbe, FormDraftRegistration } from "../hooks/use-tenon-form-scope.ts";

// The semantic Form retains probes and a revision only; local text and canonical values stay native.
export function createFormDraftOwner(store: object) {
  const drafts = new Map<string, { probe: FieldDraftProbe }>();
  const listeners = new Set<() => void>();
  let revision = 0;
  function publish() {
    revision += 1;
    for (const listener of listeners) {
      listener();
    }
  }
  return {
    store,
    getRevision: () => revision,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    entries: () =>
      [...drafts].map(([name, entry]): [string, FieldDraftProbe] => [name, entry.probe]),
    hasDraft: (name: string) => drafts.get(name)?.probe.hasDraft() ?? false,
    hasAnyDraft: () => [...drafts.values()].some(({ probe }) => probe.hasDraft()),
    getDraftError: (name: string) => drafts.get(name)?.probe.getError?.(),
    register(this: void, name: string, probe: FieldDraftProbe): FormDraftRegistration {
      const previous = drafts.get(name);
      const entry = { probe };
      drafts.set(name, entry);
      if (previous || probe.hasDraft()) {
        publish();
      }
      return {
        notify: () => {
          if (drafts.get(name) === entry) {
            publish();
          }
        },
        unregister: () => {
          if (drafts.get(name) === entry) {
            drafts.delete(name);
            // A real retirement is observable even when native reset already cleared local text.
            publish();
          }
        },
      };
    },
  };
}
