import { useContext } from "react";
import type { ReactNode } from "react";

import { TenonFormConfigContext } from "../../hooks/use-tenon-form-config.ts";
import type { TenonFormDeclaration } from "../../hooks/use-tenon-form-config.ts";
import { resolveDescriptionConfig } from "../../utils/description-config.util.ts";

// Undefined inherits; explicit false, zero and default-equal declarations keep their intent.
export function TenonFormConfigProvider({
  children,
  ...config
}: TenonFormDeclaration & { children: ReactNode }) {
  const parent = useContext(TenonFormConfigContext);
  const { description, select, cascader, date, radioGroup, checkboxGroup, upload, ...leaves } =
    config;
  const declaration: TenonFormDeclaration = { ...parent };
  for (const key of Object.keys(leaves)) {
    const value: unknown = Reflect.get(leaves, key);
    if (value !== undefined) {
      Reflect.set(declaration, key, value);
    }
  }
  declaration.description = resolveDescriptionConfig(parent.description, description);
  // Unchanged inheritance keeps Date-mode zone settings lazy for local-string consumers.
  declaration.date =
    date === undefined
      ? parent.date
      : {
          format: date.format ?? parent.date?.format,
          timeZone: date.timeZone ?? parent.date?.timeZone,
        };
  declaration.checkboxGroup = {
    orientation: checkboxGroup?.orientation ?? parent.checkboxGroup?.orientation,
  };
  declaration.radioGroup = {
    optionStyle: radioGroup?.optionStyle ?? parent.radioGroup?.optionStyle,
  };
  declaration.upload = {
    accept: upload?.accept ?? parent.upload?.accept,
    maxFileSize:
      upload?.maxFileSize === undefined ? parent.upload?.maxFileSize : upload.maxFileSize,
    maxFileCount:
      upload?.maxFileCount === undefined ? parent.upload?.maxFileCount : upload.maxFileCount,
    concurrency:
      upload?.concurrency === undefined ? parent.upload?.concurrency : upload.concurrency,
  };
  declaration.select = { virtual: select?.virtual ?? parent.select?.virtual };
  declaration.cascader = { showSearch: cascader?.showSearch ?? parent.cascader?.showSearch };
  return (
    <TenonFormConfigContext.Provider value={declaration}>
      {children}
    </TenonFormConfigContext.Provider>
  );
}
