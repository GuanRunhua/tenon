import { createContext, useContext } from "react";

import type { useCurrentAccount } from "#/hooks/use-current-account.ts";

type SettingsPanelScope = {
  isActive: boolean;
  identity: ReturnType<typeof useCurrentAccount>["identity"];
  generalDraftEpoch: number;
  colorDraftEpoch: number;
};

// The Sheet owns these lifecycle signals; portal and numeric drafts consume the actual owner scope.
export const SettingsPanelContext = createContext<SettingsPanelScope | undefined>(undefined);
export function useSettingsPanel() {
  const scope = useContext(SettingsPanelContext);
  if (!scope) {
    throw new Error("Settings controls require their Sheet panel");
  }
  return scope;
}
