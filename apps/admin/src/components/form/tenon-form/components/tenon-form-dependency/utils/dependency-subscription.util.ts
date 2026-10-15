import { debounce, throttle } from "es-toolkit/function";

import { areDependencyValuesEqual } from "./dependency-selection.util.ts";

export type DependencyForm<Model> = {
  store: {
    state: { values: Model };
    subscribe: (listener: () => void) => { unsubscribe: () => void };
  };
};

// Construction is pure: timers and native subscriptions start only after React subscribes.
export function createDependencySubscription<Snapshot extends Record<string, unknown>>(
  store: Pick<DependencyForm<unknown>["store"], "subscribe">,
  readSnapshot: () => Snapshot,
  names: readonly string[],
  mode: "realtime" | "debounce" | "throttle",
  intervalMs: number,
) {
  let snapshot = readSnapshot();
  const isEqual = (left: typeof snapshot, right: typeof snapshot) =>
    names.every((name) => areDependencyValuesEqual(name, left[name], right[name]));
  // A different selected key may publish while an equal projection keeps its previous list.
  const readCurrentSnapshot = () => {
    const next = readSnapshot();
    for (const name of names) {
      if (name.includes("[*]") && areDependencyValuesEqual(name, snapshot[name], next[name])) {
        Object.defineProperty(next, name, {
          value: snapshot[name],
          enumerable: true,
          configurable: true,
        });
      }
    }
    return next;
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      let isActive = true;
      let latest = readCurrentSnapshot();
      // Mount, configuration changes and StrictMode resubscription expose current values immediately.
      if (!isEqual(snapshot, latest)) {
        snapshot = latest;
      }
      const publish = () => {
        if (isActive && !isEqual(snapshot, latest)) {
          snapshot = latest;
          listener();
        }
      };
      const scheduled =
        mode === "throttle"
          ? throttle(publish, intervalMs, { edges: ["leading", "trailing"] })
          : debounce(publish, intervalMs, { edges: ["trailing"] });
      const subscription = store.subscribe(() => {
        const next = readCurrentSnapshot();
        if (isEqual(latest, next)) {
          return;
        }
        latest = next;
        if (isEqual(snapshot, latest)) {
          // Throttle keeps its cooldown; publish ignores the obsolete trailing selection.
          if (mode !== "throttle") {
            scheduled.cancel();
          }
        } else if (mode === "realtime") {
          publish();
        } else {
          scheduled();
        }
      });
      return () => {
        isActive = false;
        scheduled.cancel();
        subscription.unsubscribe();
      };
    },
  };
}
