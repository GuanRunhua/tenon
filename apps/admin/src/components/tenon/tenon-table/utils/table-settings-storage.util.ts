import {
  TABLE_SETTINGS_PREFIX,
  TABLE_SETTINGS_TTL,
  TABLE_SETTINGS_VERSION,
} from "../constants/table-settings.constants.ts";
import {
  newerTableSettingsCacheSchema,
  tableSettingsCacheSchema,
} from "../schemas/table-settings.schema.ts";
import type { TenonTableSettings } from "../types/tenon-table.types.ts";

// Each account owns an independent preference for each module's table.
export function getTableSettingsKey(accountId: string, persistenceKey: string) {
  return `${TABLE_SETTINGS_PREFIX}${accountId}:${persistenceKey}`;
}

// Expiry counts from the last time a table read or saved its entry.
function isExpired(savedAt: number, now: number) {
  return now - savedAt > TABLE_SETTINGS_TTL;
}

// Stored text that is not JSON decodes to nothing a schema accepts.
function decodeEntry(stored: string): unknown {
  try {
    return JSON.parse(stored);
  } catch {
    return undefined;
  }
}

// An entry a newer settings version wrote still serves a newer tab, so an older tab neither removes
// nor overwrites it.
function isFromNewerVersion(entry: unknown) {
  return newerTableSettingsCacheSchema.safeParse(entry).success;
}

// The stored form adds the version and a timestamp that the expiry counts from.
function storeTableSettings(key: string, settings: TenonTableSettings) {
  localStorage.setItem(
    key,
    JSON.stringify({ ...settings, version: TABLE_SETTINGS_VERSION, savedAt: Date.now() }),
  );
}

// Corrupt or incompatible browser memory must never prevent rendering a table. A table reads its
// entry before the layout's sweep runs, so the read applies expiry itself, and renews an entry it
// uses.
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
    const entry = decodeEntry(stored);
    const parsed = tableSettingsCacheSchema.safeParse(entry);
    if (!parsed.success) {
      if (!isFromNewerVersion(entry)) {
        localStorage.removeItem(key);
      }
      return undefined;
    }
    const { version: _version, savedAt, ...settings } = parsed.data;
    if (isExpired(savedAt, Date.now())) {
      localStorage.removeItem(key);
      return undefined;
    }
    try {
      storeTableSettings(key, settings);
    } catch {
      // A renewal that hits the quota keeps the entry it read.
    }
    return settings;
  } catch {
    // Privacy settings affect remembering choices, not current in-memory behavior.
  }
  return undefined;
}

// Save only validated preference fields, with a versioned timestamp for the layout's sweep. A newer
// tab's entry stays; this tab's change then lives only in its memory.
export function writeTableSettings(
  accountId: string,
  persistenceKey: string,
  settings: TenonTableSettings,
) {
  const key = getTableSettingsKey(accountId, persistenceKey);
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null && isFromNewerVersion(decodeEntry(stored))) {
      return;
    }
    storeTableSettings(key, settings);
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
      // A current entry goes once expired; any other goes unless a newer version wrote it.
      const entry = decodeEntry(localStorage.getItem(key) ?? "null");
      const parsed = tableSettingsCacheSchema.safeParse(entry);
      if (parsed.success ? isExpired(parsed.data.savedAt, now) : !isFromNewerVersion(entry)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // A blocked store needs no cleanup to keep application navigation working.
  }
}
