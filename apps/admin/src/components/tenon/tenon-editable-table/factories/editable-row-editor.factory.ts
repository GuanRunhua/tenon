import type { DeepKeys } from "@tanstack/react-form";
import type { ReactNode } from "react";

import type { TenonEditableTableEditor } from "../types/tenon-editable-table.types.ts";

// Keep display column identity separate from the exact writable native Form path.
export function createEditableRowEditor<Model>() {
  return function defineEditor<const Name extends DeepKeys<Model>>(configuration: {
    columnId: string;
    name: Name;
    render: (name: Name) => ReactNode;
  }): TenonEditableTableEditor<Name> {
    return {
      columnId: configuration.columnId,
      name: configuration.name,
      render: () => configuration.render(configuration.name),
    };
  };
}
