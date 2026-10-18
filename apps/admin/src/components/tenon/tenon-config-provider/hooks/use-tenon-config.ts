import { createContext, useContext } from "react";

import { DEFAULT_TENON_CONFIG, getTenonConfigSnapshot } from "#/lib/utils/tenon-config.util.ts";

export const TenonConfigContext = createContext(getTenonConfigSnapshot(DEFAULT_TENON_CONFIG));
// Standalone kit reads are pure and return normalized defaults without writing global DOM.
export function useTenonConfig() {
  return useContext(TenonConfigContext);
}
