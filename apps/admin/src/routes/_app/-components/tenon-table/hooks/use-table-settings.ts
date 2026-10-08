import { useRouteContext } from "@tanstack/react-router";
import type { CellData, ColumnDef, RowData } from "@tanstack/react-table";
import { useMemo, useState } from "react";

import { useMediaQuery } from "#/hooks/use-media-query.ts";
import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";
import type {
  TenonTableSettings,
  TenonTableSettingsProp,
} from "#/routes/_app/-components/tenon-table/types/tenon-table.types.ts";
import {
  getTableSettingsDefaults,
  mergeTableSettings,
  reconcileTableSettings,
  resetTableSettings,
} from "#/routes/_app/-components/tenon-table/utils/table-settings.util.ts";
import type { ReconciledTableSettings } from "#/routes/_app/-components/tenon-table/utils/table-settings.util.ts";
import { tableSettingsSchema } from "#/routes/_app/-schemas/table-settings.schema.ts";
import {
  readTableSettings,
  removeTableSettings,
  writeTableSettings,
} from "#/routes/_app/-utils/table-settings-storage.util.ts";

// The nearest signed-in route already owns the account; source modes never need an account prop.
export function useTableSettings<Row extends RowData, Value extends CellData>(
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Row, Value>[],
  settings?: TenonTableSettingsProp,
) {
  const context = useRouteContext({ strict: false });
  const accountId = "me" in context ? context.me?.id : undefined;
  const persistenceKey = settings?.persistenceKey;
  const isControlled = settings !== undefined && "value" in settings;
  const desktop = useMediaQuery("(min-width: 768px)");
  const defaults = useMemo(() => getTableSettingsDefaults(columns), [columns]);
  const [memory, setMemory] = useState<TenonTableSettings | null>(() =>
    !isControlled && persistenceKey && accountId
      ? (readTableSettings(accountId, persistenceKey) ?? null)
      : null,
  );
  const controlled = useMemo(() => {
    const parsed = tableSettingsSchema.safeParse(settings?.value);
    return parsed.success ? parsed.data : null;
  }, [settings?.value]);
  const raw = isControlled ? controlled : memory;
  const value = useMemo(() => reconcileTableSettings(defaults, raw), [defaults, raw]);

  // A single owner receives each committed edit; blocked browser storage leaves memory working.
  function commit(next: TenonTableSettings | null) {
    if (!isControlled) {
      setMemory(next);
      if (persistenceKey && accountId) {
        if (next === null) {
          removeTableSettings(accountId, persistenceKey);
        } else {
          writeTableSettings(accountId, persistenceKey, next);
        }
      }
    }
    settings?.onChange?.(next);
  }
  // Merge before writing so permission-gated columns retain their last preferences.
  function update(next: ReconciledTableSettings) {
    commit(mergeTableSettings(defaults, raw, next));
  }
  // Reset owns columns only; density remains a separate preference.
  function reset() {
    commit(resetTableSettings(raw));
  }
  // Density shares the existing preference owner while preserving all saved column fields and absent ids.
  function setDensity(density: NonNullable<TenonTableSettings["density"]>) {
    commit({ ...raw, density });
  }
  return {
    defaults,
    value,
    raw,
    desktop,
    update,
    reset,
    density: raw?.density ?? "standard",
    setDensity,
  };
}
