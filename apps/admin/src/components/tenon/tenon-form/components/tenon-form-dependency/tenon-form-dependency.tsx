import { useState, useSyncExternalStore } from "react";

import type {
  TenonFormDependencyComponent,
  TenonFormDependencyValues,
} from "../../types/tenon-form-dependency.types.ts";
import { readDependencySelection } from "./utils/dependency-selection.util.ts";
import { createDependencySubscription } from "./utils/dependency-subscription.util.ts";
import type { DependencyForm } from "./utils/dependency-subscription.util.ts";

// Bind one DOM-free member to the native form; no FieldApi or editable state is created.
export function createTenonFormDependency<Model>(
  form: DependencyForm<Model>,
): TenonFormDependencyComponent<TenonFormDependencyValues<Model>> {
  return function TenonFormDependency({ names, children, debounceMs, throttleMs }) {
    if (debounceMs !== undefined && throttleMs !== undefined) {
      throw new Error("Dependency debounceMs and throttleMs are mutually exclusive.");
    }
    for (const interval of [debounceMs, throttleMs]) {
      if (interval !== undefined && (!Number.isFinite(interval) || interval < 0)) {
        throw new Error("Dependency timing must be finite nonnegative milliseconds.");
      }
    }
    const intervalMs = debounceMs ?? throttleMs ?? 0;
    let mode: "realtime" | "debounce" | "throttle" = "realtime";
    if (intervalMs > 0) {
      mode = debounceMs === undefined ? "throttle" : "debounce";
    }
    const key = JSON.stringify([names, mode, intervalMs]);
    const readSnapshot = () => readDependencySelection(form.store.state.values, names);
    const [configuration, setConfiguration] = useState(() => ({
      key,
      adapter: createDependencySubscription(form.store, readSnapshot, names, mode, intervalMs),
    }));
    let adapter = configuration.adapter;
    // Equal inline arrays keep their subscription; a real configuration change replaces it at commit.
    if (configuration.key !== key) {
      adapter = createDependencySubscription(form.store, readSnapshot, names, mode, intervalMs);
      setConfiguration({ key, adapter });
    }
    return children(
      useSyncExternalStore(adapter.subscribe, adapter.getSnapshot, adapter.getSnapshot),
    );
  };
}
