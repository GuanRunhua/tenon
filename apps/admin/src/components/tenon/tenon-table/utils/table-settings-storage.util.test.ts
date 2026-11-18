import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  TABLE_SETTINGS_TTL,
  TABLE_SETTINGS_VERSION,
} from "../constants/table-settings.constants.ts";
import {
  getTableSettingsKey,
  readTableSettings,
  removeTableSettings,
  sweepTableSettings,
  writeTableSettings,
} from "./table-settings-storage.util.ts";

const ENTRIES = new Map<string, string>();
beforeEach(() => {
  ENTRIES.clear();
  vi.stubGlobal("localStorage", {
    get length() {
      return ENTRIES.size;
    },
    key: (index: number) => [...ENTRIES.keys()][index] ?? null,
    getItem: (key: string) => ENTRIES.get(key) ?? null,
    setItem: (key: string, value: string) => ENTRIES.set(key, value),
    removeItem: (key: string) => ENTRIES.delete(key),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("isolates accounts and tables, round-trips settings and removes on reset", () => {
  const value = {
    order: ["title"],
    hidden: ["secret"],
    pinning: { start: ["title"], end: [] },
    sizes: { title: 9999 },
    density: "compact" as const,
  };
  expect(getTableSettingsKey("account", "records")).toBe("tenon.table:account:records");
  writeTableSettings("account", "records", value);
  expect(readTableSettings("account", "records")).toStrictEqual(value);
  expect(readTableSettings("other", "records")).toBeUndefined();
  expect(readTableSettings("account", "other")).toBeUndefined();
  removeTableSettings("account", "records");
  expect(ENTRIES.size).toBe(0);
});

it.each([
  "{",
  "[]",
  JSON.stringify({ version: 0, savedAt: 1 }),
  JSON.stringify({ version: 1, savedAt: 1, sizes: { title: 200 }, grow: { title: 1 } }),
  JSON.stringify({ version: 2, savedAt: 1, hidden: "title" }),
  JSON.stringify({ version: 2, savedAt: 1, sizes: { title: "200" } }),
  JSON.stringify({ version: 2, savedAt: 1, accountId: "foreign" }),
  // Every v2 write carried header resizing before it left the settings.
  JSON.stringify({ version: 2, savedAt: 1, density: "compact", enableColumnResizing: true }),
])("removes malformed or incompatible entries: %s", (entry) => {
  const key = getTableSettingsKey("account", "records");
  ENTRIES.set(key, entry);
  expect(readTableSettings("account", "records")).toBeUndefined();
  expect(ENTRIES.has(key)).toBe(false);
});

it("leaves an entry from a newer settings version for the newer tab that wrote it", () => {
  const key = getTableSettingsKey("account", "records");
  const entry = JSON.stringify({
    version: TABLE_SETTINGS_VERSION + 1,
    savedAt: 1,
    columns: { title: { width: 200 } },
  });
  ENTRIES.set(key, entry);
  expect(readTableSettings("account", "records")).toBeUndefined();
  sweepTableSettings(TABLE_SETTINGS_TTL + 100);
  expect(ENTRIES.get(key)).toBe(entry);
});

it("keeps an entry from a newer settings version when this version saves settings", () => {
  const key = getTableSettingsKey("account", "records");
  const entry = JSON.stringify({ version: TABLE_SETTINGS_VERSION + 1, savedAt: 1, columns: {} });
  ENTRIES.set(key, entry);
  writeTableSettings("account", "records", { hidden: ["secret"] });
  expect(ENTRIES.get(key)).toBe(entry);
});

it("sweeps expired and unparseable entries while retaining fresh and other prefixes", () => {
  const now = TABLE_SETTINGS_TTL + 100;
  ENTRIES.set("tenon.table:old:records", JSON.stringify({ version: 2, savedAt: 99 }));
  ENTRIES.set("tenon.table:edge:records", JSON.stringify({ version: 2, savedAt: 100 }));
  ENTRIES.set("tenon.table:bad:records", "bad");
  ENTRIES.set("tenon.tabs", "bad");
  sweepTableSettings(now);
  expect([...ENTRIES.keys()]).toStrictEqual(["tenon.table:edge:records", "tenon.tabs"]);
});

const DAY_MS = 24 * 60 * 60 * 1000;

it("counts expiry from the last read: an entry read on day 179 survives a sweep on day 200", () => {
  vi.spyOn(Date, "now").mockReturnValue(DAY_MS);
  writeTableSettings("account", "records", { hidden: ["secret"] });
  vi.mocked(Date.now).mockReturnValue(DAY_MS + 179 * DAY_MS);
  expect(readTableSettings("account", "records")).toStrictEqual({ hidden: ["secret"] });
  sweepTableSettings(DAY_MS + 200 * DAY_MS);
  expect([...ENTRIES.keys()]).toStrictEqual([getTableSettingsKey("account", "records")]);
});

it("removes an entry first read after it expired, without returning it", () => {
  vi.spyOn(Date, "now").mockReturnValue(DAY_MS);
  writeTableSettings("account", "records", { hidden: ["secret"] });
  vi.mocked(Date.now).mockReturnValue(DAY_MS + 181 * DAY_MS);
  expect(readTableSettings("account", "records")).toBeUndefined();
  expect(ENTRIES.size).toBe(0);
});

it("returns and keeps an entry whose renewal hits a storage quota", () => {
  writeTableSettings("account", "records", { hidden: ["secret"] });
  const stored = ENTRIES.get(getTableSettingsKey("account", "records"));
  const write = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new DOMException("quota", "QuotaExceededError");
  });
  expect(readTableSettings("account", "records")).toStrictEqual({ hidden: ["secret"] });
  expect(write).toHaveBeenCalledExactlyOnceWith(
    getTableSettingsKey("account", "records"),
    expect.any(String),
  );
  expect(ENTRIES.get(getTableSettingsKey("account", "records"))).toBe(stored);
});

it("treats blocked reads, quota writes and blocked removal as optional storage", () => {
  vi.stubGlobal("localStorage", {
    getItem() {
      throw new DOMException("blocked", "SecurityError");
    },
    setItem() {
      throw new DOMException("quota", "QuotaExceededError");
    },
    removeItem() {
      throw new DOMException("blocked", "SecurityError");
    },
    get length() {
      throw new DOMException("blocked", "SecurityError");
    },
  });
  expect(readTableSettings("account", "records")).toBeUndefined();
  expect(() => writeTableSettings("account", "records", { hidden: [] })).not.toThrow();
  expect(() => removeTableSettings("account", "records")).not.toThrow();
  expect(() => sweepTableSettings()).not.toThrow();
});
