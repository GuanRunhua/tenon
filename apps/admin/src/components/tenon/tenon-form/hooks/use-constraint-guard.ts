import { useLayoutEffect, useMemo, useState } from "react";

type GuardMeta = { isTouched: boolean; errorMap: { onSubmit?: unknown } };
type GuardBinding = {
  store: { subscribe: (listener: () => void) => { unsubscribe: () => void } };
  name: string;
  getAttempts: () => number;
  getValue: () => unknown;
  getMeta: () => GuardMeta | undefined;
  setMeta: (updater: <Meta extends GuardMeta>(previous: Meta) => Meta) => void;
  getFailure: (draft: string) => string | undefined;
  // Count rules report once the field is touched; other constraints wait for a submit attempt.
  activateOnTouch?: boolean;
};

// Native metadata owns validity, including changes during later form-level asynchronous work.
function getErrors(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value ? [value] : [];
}

// A binding-scoped owner retains exact native error references without adding another validator store.
function createConstraintGuard(scope: Pick<GuardBinding, "store" | "name">, retire: () => void) {
  let binding: GuardBinding | undefined;
  function readBinding() {
    if (!binding) {
      throw new Error("Constraint guard requires a mounted binding");
    }
    return binding;
  }
  let draft = "";
  let owned: readonly unknown[] | undefined;
  let retained: unknown;
  const ownedResults = new WeakMap<readonly unknown[], unknown>();
  let wasTouched = false;
  let syncBusiness: unknown;
  let syncValue: unknown;
  // Only an exact owned slot may be retired; a newer business failure always survives.
  function retireOwned(owner = readBinding()) {
    const slot = owner.getMeta()?.errorMap.onSubmit;
    if (Array.isArray(slot) && ownedResults.has(slot)) {
      const replacement = ownedResults.get(slot);
      owned = undefined;
      retained = undefined;
      owner.setMeta((previous) => ({
        ...previous,
        errorMap: { ...previous.errorMap, onSubmit: replacement },
      }));
    }
  }
  // Retain the exact caller portion so recovery removes only the intrinsic failure.
  function merge(business: unknown): unknown {
    const failure = readBinding().getFailure(draft);
    if (!failure) {
      return business;
    }
    retained = business;
    owned = [failure, ...getErrors(business)];
    ownedResults.set(owned, business);
    return owned;
  }
  // Native store notifications enforce current policy during later form-level async work.
  function publish(force = false) {
    const owner = readBinding();
    const meta = owner.getMeta();
    if (!meta) {
      return;
    }
    // shortcut: clearing touched also retires edits; prefer a dedicated native reset event if provided.
    if (wasTouched && !meta.isTouched) {
      draft = "";
      owned = undefined;
      retained = undefined;
      retire();
    }
    wasTouched = meta.isTouched;
    const isActive =
      force ||
      owner.getAttempts() > 0 ||
      (owner.activateOnTouch ? meta.isTouched : owned !== undefined);
    if (!isActive) {
      retireOwned(owner);
      owned = undefined;
      retained = undefined;
      return;
    }
    const failure = owner.getFailure(draft);
    if (!failure) {
      retireOwned();
      return;
    }
    const slot = meta.errorMap.onSubmit;
    if (slot === owned && owned?.[0] === failure) {
      return;
    }
    if (slot !== owned) {
      retained = Array.isArray(slot) && ownedResults.has(slot) ? ownedResults.get(slot) : slot;
    }
    const result = [failure, ...getErrors(retained)];
    owned = result;
    ownedResults.set(result, retained);
    owner.setMeta((previous) => ({
      ...previous,
      isTouched: force || previous.isTouched,
      errorMap: { ...previous.errorMap, onSubmit: result },
    }));
  }
  return {
    store: scope.store,
    name: scope.name,
    update: (next: GuardBinding) => {
      binding = next;
      publish();
    },
    mergeSync: (business: unknown) => {
      syncBusiness = business;
      syncValue = readBinding().getValue();
      return merge(business);
    },
    mergeAsync: (business: unknown, retainSync: boolean) => {
      const sync =
        retainSync && Object.is(syncValue, readBinding().getValue()) ? syncBusiness : undefined;
      const combined =
        sync && business
          ? [
              ...(Array.isArray(sync) ? sync : [sync]),
              ...(Array.isArray(business) ? business : [business]),
            ]
          : business || sync;
      return merge(combined);
    },
    publish,
    getDraft: () => draft,
    setDraft: (value: string) => {
      draft = value;
      if (value !== "") {
        readBinding().setMeta((previous) => ({ ...previous, isTouched: true }));
      }
      publish();
    },
    dispose: () => {
      draft = "";
      retireOwned();
    },
  };
}

// Shared by TagInput, CheckboxGroup, Cascader and Upload: each supplies only its intrinsic failure.
export function useConstraintGuard(binding: GuardBinding) {
  const [retirement, setRetirement] = useState(0);
  const guard = useMemo(
    () =>
      createConstraintGuard({ store: binding.store, name: binding.name }, () =>
        setRetirement((value) => value + 1),
      ),
    [binding.store, binding.name],
  );
  useLayoutEffect(() => {
    const subscription = guard.store.subscribe(() => guard.publish());
    return () => {
      subscription.unsubscribe();
      guard.dispose();
    };
  }, [guard]);
  useLayoutEffect(() => guard.update(binding));
  return { ...guard, retirement };
}
