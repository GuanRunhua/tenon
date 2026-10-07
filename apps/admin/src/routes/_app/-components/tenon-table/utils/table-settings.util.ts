import type { CellData, ColumnDef, RowData } from "@tanstack/react-table";

import {
  TABLE_COLUMN_WIDTHS,
  TABLE_COLUMN_MIN_SIZE,
  TABLE_COLUMN_MAX_SIZE,
} from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";
import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";
import type { TenonTableSettings } from "#/routes/_app/-components/tenon-table/types/tenon-table.types.ts";
import { tableSettingsSchema } from "#/routes/_app/-schemas/table-settings.schema.ts";

export type ReconciledTableSettings = Required<
  Pick<TenonTableSettings, "order" | "hidden" | "pinning" | "sizes">
>;
type ColumnDefaults = {
  id: string;
  size: number;
  minSize: number;
  maxSize: number;
  canHide: boolean;
  canPin: boolean;
  defaultHidden: boolean;
  defaultPin?: "start" | "end";
};
export type TableSettingsDefaults = { columns: ColumnDefaults[] };

// Read declared leaf definitions; visibility and permissions never erase saved absent ids.
export function getTableSettingsDefaults<Row extends RowData, Value extends CellData>(
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Row, Value>[],
): TableSettingsDefaults {
  const leaves: ColumnDefaults[] = [];
  for (const column of columns) {
    if ("columns" in column && column.columns?.length) {
      leaves.push(...getTableSettingsDefaults(column.columns).columns);
      continue;
    }
    let id = column.id;
    if (!id && "accessorKey" in column && typeof column.accessorKey === "string") {
      // TanStack uses normalized paths as column ids, while query fields keep their declared keys.
      id = column.accessorKey.replaceAll(".", "_");
    }
    if (!id && typeof column.header === "string") {
      id = column.header;
    }
    if (!id) {
      continue;
    }
    const valueType = column.meta?.valueType;
    const type = typeof valueType === "string" ? valueType : valueType?.type;
    // Generic conditional metadata still resolves to the same existing runtime width policy.
    const widths: Readonly<Record<string, number>> = TABLE_COLUMN_WIDTHS;
    const minSize = column.minSize ?? TABLE_COLUMN_MIN_SIZE;
    const maxSize = column.maxSize ?? TABLE_COLUMN_MAX_SIZE;
    leaves.push({
      id,
      minSize,
      maxSize,
      size: Math.min(
        maxSize,
        Math.max(
          minSize,
          column.size ?? (type ? widths[type] : undefined) ?? TABLE_COLUMN_WIDTHS.text,
        ),
      ),
      canHide: column.enableHiding !== false,
      canPin: column.enablePinning !== false,
      defaultHidden: column.meta?.defaultHidden ?? false,
      defaultPin: column.meta?.defaultPin,
    });
  }
  return { columns: leaves };
}

// Insert new ids after their nearest predecessor without disturbing a saved manual order.
function insertMissingColumns(order: string[], declared: readonly string[]) {
  const next = [...new Set(order)];
  for (const [index, id] of declared.entries()) {
    if (next.includes(id)) {
      continue;
    }
    const preceding = declared
      .slice(0, index)
      .reverse()
      .find((candidate) => next.includes(candidate));
    next.splice(preceding ? next.indexOf(preceding) + 1 : 0, 0, id);
  }
  return next;
}

// All sources share validation, module defaults, native flags and width clamping.
export function reconcileTableSettings(
  defaults: TableSettingsDefaults,
  saved: unknown,
): ReconciledTableSettings {
  const parsed = tableSettingsSchema.safeParse(saved);
  const value = parsed.success ? parsed.data : {};
  const declared = defaults.columns.map((column) => column.id);
  const order = insertMissingColumns(
    (value.order ?? declared).filter((id) => declared.includes(id)),
    declared,
  );
  const hidden: string[] = [];
  const start: string[] = [];
  const end: string[] = [];
  const sizes: Record<string, number> = {};
  for (const column of defaults.columns) {
    const isNew = value.order !== undefined && !value.order.includes(column.id);
    if (
      column.canHide &&
      (value.hidden === undefined || isNew
        ? column.defaultHidden
        : value.hidden.includes(column.id))
    ) {
      hidden.push(column.id);
    }
    if (column.canPin && (value.pinning === undefined || isNew)) {
      if (column.defaultPin === "start") {
        start.push(column.id);
      }
      if (column.defaultPin === "end") {
        end.push(column.id);
      }
    }
    sizes[column.id] = Math.min(
      column.maxSize,
      Math.max(column.minSize, value.sizes?.[column.id] ?? column.size),
    );
  }
  if (value.pinning) {
    const canPin = (id: string) =>
      defaults.columns.some((column) => column.id === id && column.canPin);
    start.unshift(...new Set(value.pinning.start.filter(canPin)));
    end.push(...new Set(value.pinning.end.filter((id) => canPin(id) && !start.includes(id))));
  }
  return { order, hidden, pinning: { start: [...new Set(start)], end: [...new Set(end)] }, sizes };
}

// Retain permission-gated/removed ids in raw preferences so returning columns recover them.
export function mergeTableSettings(
  defaults: TableSettingsDefaults,
  raw: TenonTableSettings | null,
  next: ReconciledTableSettings,
): TenonTableSettings {
  const known = new Set(defaults.columns.map((column) => column.id));
  const absent = (ids?: string[]) => (ids ?? []).filter((id) => !known.has(id));
  return {
    ...raw,
    order: insertMissingColumns(next.order, raw?.order ?? []),
    hidden: [...absent(raw?.hidden), ...next.hidden],
    pinning: {
      start: insertMissingColumns(next.pinning.start, absent(raw?.pinning?.start)),
      end: insertMissingColumns(next.pinning.end, absent(raw?.pinning?.end)),
    },
    sizes: {
      ...Object.fromEntries(Object.entries(raw?.sizes ?? {}).filter(([id]) => !known.has(id))),
      ...next.sizes,
    },
  };
}

// Narrow viewports apply module end pins only; wider ones release inner pins until space remains.
export function getAppliedTablePinning(
  defaults: TableSettingsDefaults,
  settings: ReconciledTableSettings,
  desktop: boolean,
  width: number,
) {
  const visible = (id: string) => !settings.hidden.includes(id);
  const pinning = desktop
    ? { start: settings.pinning.start.filter(visible), end: settings.pinning.end.filter(visible) }
    : {
        start: [],
        end: defaults.columns
          .filter((column) => column.canPin && column.defaultPin === "end" && visible(column.id))
          .map((column) => column.id),
      };
  const total = (ids: string[]) => ids.reduce((sum, id) => sum + (settings.sizes[id] ?? 0), 0);
  let isCapped = false;
  if (desktop && width > 0) {
    while (total(pinning.start) + total(pinning.end) > (width * 2) / 3) {
      if (total(pinning.start) >= total(pinning.end)) {
        pinning.start.pop();
      } else {
        pinning.end.shift();
      }
      isCapped = true;
    }
  }
  return { pinning, isCapped };
}

// Menu pinning inserts at the inner edge; unpinning leaves the manual order intact.
export function pinTableColumn(
  settings: ReconciledTableSettings,
  id: string,
  side: "start" | "end" | false,
): ReconciledTableSettings {
  const start = settings.pinning.start.filter((value) => value !== id);
  const end = settings.pinning.end.filter((value) => value !== id);
  if (side === "start") {
    start.push(id);
  }
  if (side === "end") {
    end.unshift(id);
  }
  return { ...settings, pinning: { start, end } };
}

// Column Reset leaves density to its own control and removes an otherwise empty value.
export function resetTableSettings(settings: TenonTableSettings | null): TenonTableSettings | null {
  return settings?.density ? { density: settings.density } : null;
}
