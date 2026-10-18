import { useStore } from "zustand";

import { preferenceStore } from "#/lib/instances/appearance.instance.ts";
import type { PreferenceSnapshot } from "#/lib/instances/appearance.instance.ts";

// Account/editor state is raw personal intent; generic rendering consumes Tenon configuration.
// Subscribes to one selection: the component re-renders only when that selection changes.
export function usePreferences<T>(selector: (state: PreferenceSnapshot) => T): T {
  return useStore(preferenceStore, selector);
}
