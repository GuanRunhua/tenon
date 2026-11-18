import { createContext, useContext } from "react";

import {
  DEFAULT_TENON_CONFIG,
  deriveConfigColors,
  getTenonConfigSnapshot,
} from "#/lib/utils/tenon-config.util.ts";

const DEFAULT_ROLES = deriveConfigColors(DEFAULT_TENON_CONFIG);
export const TenonConfigContext = createContext(
  getTenonConfigSnapshot(DEFAULT_TENON_CONFIG, DEFAULT_ROLES),
);
export const TenonConfigRolesContext = createContext(DEFAULT_ROLES);
// Standalone kit reads are pure and return normalized defaults without writing global DOM.
export function useTenonConfig() {
  return useContext(TenonConfigContext);
}
// Both modes' derived role colours, which the Provider derives once per config.
export function useTenonConfigRoles() {
  return useContext(TenonConfigRolesContext);
}
