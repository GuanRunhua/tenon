import { useInsertionEffect, useMemo } from "react";
import type { ReactNode } from "react";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonConfigInput } from "#/lib/types/tenon-config.types.ts";
import { applyTenonConfig } from "#/lib/utils/tenon-config-dom.util.ts";
import {
  deriveConfigColors,
  getTenonConfigSnapshot,
  resolveTenonConfig,
} from "#/lib/utils/tenon-config.util.ts";

import { TenonConfigContext, TenonConfigRolesContext } from "./hooks/use-tenon-config.ts";

type TenonConfigProviderProps = { config: TenonConfigInput; children: ReactNode };
// The controlled global boundary knows values only; callers own source, policy and persistence.
// Resolution and DOM application follow `config` identity, so callers pass a stable object.
export function TenonConfigProvider({ config: input, children }: TenonConfigProviderProps) {
  const config = useMemo(() => resolveTenonConfig({}, input), [input]);
  // The snapshot, the DOM write and Settings' paired colours share one derivation.
  const roles = useMemo(() => deriveConfigColors(config), [config]);
  const snapshot = useMemo(() => getTenonConfigSnapshot(config, roles), [config, roles]);
  useInsertionEffect(() => {
    applyTenonConfig(config, roles);
  }, [config, roles]);
  return (
    <TenonConfigContext value={snapshot}>
      <TenonConfigRolesContext value={roles}>
        <TenonFormConfigProvider {...config.form}>{children}</TenonFormConfigProvider>
      </TenonConfigRolesContext>
    </TenonConfigContext>
  );
}
