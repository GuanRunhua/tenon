import type { QueryClient } from "@tanstack/react-query";
import { createStore } from "zustand/vanilla";

import type { TenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type { FormSubmitOutcomes } from "#/components/tenon/tenon-form/utils/form-submit-outcome.util.ts";
import { getCachedAccount } from "#/lib/apis/account/utils/cached-account.util.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { PageGuardOwner, PageGuardTarget } from "#/lib/types/page-guard.types.ts";

import type { TenonEditableTableEditState } from "../types/tenon-editable-table.types.ts";

type RowForm = {
  store: {
    get: () => { values: unknown; isDefaultValue: boolean; isSubmitting: boolean };
    subscribe: (listener: () => void) => { unsubscribe: () => void };
  };
};
type RowPort = {
  name: string;
  getEditState: () => TenonEditableTableEditState;
  affects: (target: PageGuardTarget) => boolean;
  end: (reason: "saved" | "cancel" | "transition") => void;
};

// One generation owns native readers, pending state and semantic actions, never another Form model.
export function createEditableRowOwner(
  form: RowForm,
  outcomes: FormSubmitOutcomes,
  page: PageGuardScope,
  queryClient: QueryClient,
  token: object,
) {
  const store = createStore<{ pending: boolean; failure: { error: unknown } | undefined }>(() => ({
    pending: false,
    failure: undefined,
  }));
  let active = false;
  let port: RowPort | undefined;
  let formScope: TenonFormScope | undefined;
  let revision = 0;
  let previousValues = form.store.get().values;
  let interactionRevision = 0;
  let previousEditState: TenonEditableTableEditState | undefined;

  function getEditState() {
    const next = port?.getEditState() ?? { canEdit: false };
    if (
      previousEditState &&
      (next.canEdit !== previousEditState.canEdit ||
        next.isDeleted !== previousEditState.isDeleted ||
        next.submitDisabled !== previousEditState.submitDisabled)
    ) {
      interactionRevision += 1;
    }
    previousEditState = next;
    return next;
  }
  function hasSession() {
    return active && getCachedAccount(queryClient) !== undefined;
  }
  function isPending() {
    return store.getState().pending || form.store.get().isSubmitting;
  }
  function hasChanges() {
    return !form.store.get().isDefaultValue || (formScope?.hasAnyDraft() ?? false);
  }
  function canInteract() {
    const state = getEditState();
    return hasSession() && !isPending() && !page.isSealed() && state.canEdit && !state.isDeleted;
  }
  function end(reason: "saved" | "cancel" | "transition") {
    if (!active) {
      return;
    }
    active = false;
    if (reason !== "saved") {
      formScope?.reset();
    }
    formScope?.serverFeedback.retire();
    outcomes.clear();
    port?.end(reason);
  }
  const guard: PageGuardOwner = {
    get name() {
      return port?.name ?? "";
    },
    read: () => {
      getEditState();
      return {
        session: token,
        revision,
        interactionRevision: interactionRevision + (formScope?.getDraftRevision() ?? 0),
        isDirty: hasSession() && hasChanges(),
        isPending: hasSession() && isPending(),
      };
    },
    affects: (target) => port?.affects(target) ?? true,
    discard: () => end("transition"),
  };

  return {
    store,
    guard,
    update: (next: RowPort) => {
      port = next;
      getEditState();
    },
    attach: (scope: TenonFormScope) => {
      formScope = scope;
      return () => {
        if (formScope === scope) {
          formScope = undefined;
        }
      };
    },
    mount: () => {
      active = true;
      const subscription = form.store.subscribe(() => {
        const values = form.store.get().values;
        if (values !== previousValues) {
          previousValues = values;
          revision += 1;
        }
      });
      return () => {
        active = false;
        subscription.unsubscribe();
        formScope?.serverFeedback.retire();
        outcomes.clear();
      };
    },
    isActive: () => active,
    isPending,
    canInteract,
    end,
    reset: () => {
      if (canInteract()) {
        formScope?.reset();
      }
    },
    cancel: () => {
      if (active && !isPending() && !page.isSealed()) {
        end("cancel");
      }
    },
    async save() {
      if (!canInteract() || getEditState().submitDisabled || !hasChanges() || !formScope) {
        return;
      }
      const scope = formScope;
      store.setState({ pending: true, failure: undefined });
      outcomes.clear();
      try {
        const status = await scope.submitWithStatus();
        const outcome =
          status.submissionAttempt === undefined
            ? undefined
            : outcomes.take(status.submissionAttempt);
        if (active && !status.isFailed && outcome === "completed") {
          end("saved");
        } else if (active && status.isFailed) {
          scope.focusErrors();
        }
      } catch (error) {
        if (active) {
          store.setState({ failure: { error } });
        }
      } finally {
        if (active) {
          store.setState({ pending: false });
        }
      }
    },
  };
}

export type EditableRowOwner = ReturnType<typeof createEditableRowOwner>;
