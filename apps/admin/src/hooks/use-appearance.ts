import { useSyncExternalStore } from "react";

import {
  getAppearanceSnapshot,
  getServerAppearanceSnapshot,
  subscribeAppearance,
} from "#/lib/instances/appearance.instance.ts";

// Both layouts consume the same browser appearance while the server keeps its stable shell snapshot.
export function useAppearance() {
  return useSyncExternalStore(
    subscribeAppearance,
    getAppearanceSnapshot,
    getServerAppearanceSnapshot,
  );
}
