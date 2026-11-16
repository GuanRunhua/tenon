import type { TenonTableSettings } from "../../../types/tenon-table.types.ts";
import type { TableSettingsDefaults } from "../../../utils/table-settings.util.ts";

// What body and skeleton cells read to size, pad and place themselves.
export type RowLayout = {
  defaults: TableSettingsDefaults;
  density: NonNullable<TenonTableSettings["density"]>;
  fillColumnId: string | undefined;
};
