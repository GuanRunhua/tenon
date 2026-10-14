import { useContext } from "react";
import type { ReactNode } from "react";

import { TenonFormConfigContext } from "../../hooks/use-tenon-form-config.ts";
import type { TenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { resolveDescriptionConfig } from "../../utils/description-config.util.ts";

// Undefined inherits; explicit false, zero and default-equal declarations keep their intent.
export function TenonFormConfigProvider({
  children,
  ...config
}: TenonFormConfig & { children: ReactNode }) {
  const parent = useContext(TenonFormConfigContext);
  const { description, select, ...leaves } = config;
  const declaration: TenonFormConfig = { ...parent };
  for (const key of Object.keys(leaves)) {
    const value: unknown = Reflect.get(leaves, key);
    if (value !== undefined) {
      Reflect.set(declaration, key, value);
    }
  }
  declaration.description = resolveDescriptionConfig(parent.description, description);
  declaration.select = {
    maxPageCount: select?.maxPageCount ?? parent.select?.maxPageCount,
    virtual: select?.virtual ?? parent.select?.virtual,
  };
  if (
    declaration.select.maxPageCount !== undefined &&
    (!Number.isSafeInteger(declaration.select.maxPageCount) || declaration.select.maxPageCount < 0)
  ) {
    throw new RangeError("select.maxPageCount must be a non-negative safe integer");
  }
  return (
    <TenonFormConfigContext.Provider value={declaration}>
      {children}
    </TenonFormConfigContext.Provider>
  );
}
