import { useStore } from "zustand";

import { appearanceStore } from "#/lib/instances/appearance.instance.ts";
import type { AppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";

// Account/editor state is raw personal intent; generic rendering consumes Tenon configuration.
// Subscribes to one selection: the component re-renders only when that selection changes.
export function usePreferences<T>(selector: (state: AppearanceSnapshot) => T): T {
  return useStore(appearanceStore, selector);
}
