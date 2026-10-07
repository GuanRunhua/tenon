import type { TenonTableSettings } from "#/routes/_app/-components/tenon-table/types/tenon-table.types.ts";
import {
  TABLE_SETTINGS_PREFIX,
  TABLE_SETTINGS_TTL,
  TABLE_SETTINGS_VERSION,
} from "#/routes/_app/-constants/table-settings.constants.ts";
import { tableSettingsCacheSchema } from "#/routes/_app/-schemas/table-settings.schema.ts";

// Each account owns an independent preference for each module's table.
export function getTableSettingsKey(accountId: string, persistenceKey: string) {
  return `${TABLE_SETTINGS_PREFIX}${accountId}:${persistenceKey}`;
}

// Corrupt or incompatible browser memory must never prevent rendering a table.
export function readTableSettings(
  accountId: string,
  persistenceKey: string,
): TenonTableSettings | undefined {
  const key = getTableSettingsKey(accountId, persistenceKey);
  try {
    const stored = localStorage.getItem(key);
    if (stored === null) {
      return undefined;
    }
    try {
      const {
        version: _version,
        savedAt: _savedAt,
        ...settings
      } = tableSettingsCacheSchema.parse(JSON.parse(stored));
      return settings;
    } catch {
      localStorage.removeItem(key);
    }
  } catch {
    // Privacy settings affect remembering choices, not current in-memory behavior.
  }
  return undefined;
}

// Save only validated preference fields, with a versioned timestamp for the layout's sweep.
export function writeTableSettings(
  accountId: string,
  persistenceKey: string,
  settings: TenonTableSettings,
) {
  try {
    localStorage.setItem(
      getTableSettingsKey(accountId, persistenceKey),
      JSON.stringify({ ...settings, version: TABLE_SETTINGS_VERSION, savedAt: Date.now() }),
    );
  } catch {
    // Quota and privacy failures leave the mounted table usable.
  }
}

// Reset retires just this account's table entry.
export function removeTableSettings(accountId: string, persistenceKey: string) {
  try {
    localStorage.removeItem(getTableSettingsKey(accountId, persistenceKey));
  } catch {
    // Storage is optional; the hook still resets its memory.
  }
}

// Snapshot keys before removing any, since Storage indices shift after removal.
export function sweepTableSettings(now = Date.now()) {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) {
      if (!key?.startsWith(TABLE_SETTINGS_PREFIX)) {
        continue;
      }
      try {
        const entry = tableSettingsCacheSchema.parse(
          JSON.parse(localStorage.getItem(key) ?? "null"),
        );
        if (now - entry.savedAt > TABLE_SETTINGS_TTL) {
          localStorage.removeItem(key);
        }
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // A blocked store needs no cleanup to keep application navigation working.
  }
}
