import { afterEach, expect, it, vi } from "vite-plus/test";

import {
  APPEARANCE_CACHE_VERSION,
  DEFAULT_APPEARANCE,
} from "#/lib/constants/appearance.constants.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import { DEFAULT_BRAND_COLOR, preferencesSchema } from "@tenon/contracts/schemas";

// Each browser/module lifetime gets its own real store; only platform capabilities are fixtures.
async function createBrowserStore(cache: unknown = null, isDark = false, denied = false) {
  vi.resetModules();
  const listeners = new Set<() => void>();
  const media = {
    matches: isDark,
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  };
  const root = {
    classList: { toggle: vi.fn<(name: string, value: boolean) => void>() },
    style: {
      setProperty: vi.fn<(name: string, value: string) => void>(),
      removeProperty: vi.fn<(name: string) => void>(),
    },
    dataset: {},
  };
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("window", {
    matchMedia: () => {
      if (denied) {
        throw new Error("denied");
      }
      return media;
    },
  });
  const writes = vi.fn<(name: string, value: string) => void>();
  vi.stubGlobal("localStorage", {
    getItem: () => {
      if (denied) {
        throw new Error("denied");
      }
      return JSON.stringify(cache);
    },
    setItem: writes,
  });
  const store = await import("./appearance.instance.ts");
  return { store, media, listeners, root, writes };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps server reads immutable and initializes browser memory before any account source", async () => {
  vi.resetModules();
  const server = await import("./appearance.instance.ts");
  server.applyAccountAppearance({
    id: "server",
    isPasswordSetupRequired: false,
    preferences: preferencesSchema.parse({ themeMode: "dark" }),
  });
  expect(server.getAppearanceSnapshot()).toBe(server.appearanceStore.getInitialState());
  const { store, root } = await createBrowserStore({
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "dark",
    brandColor: "#245fd4",
    css: deriveColorCore(DEFAULT_BRAND_COLOR).css,
  });
  store.initializeAppearance();
  expect(store.getAppearanceSnapshot().isDark).toBe(true);
  expect(store.getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  expect(store.appearanceStore.getInitialState().preferences).toStrictEqual(DEFAULT_APPEARANCE);
  expect(root.classList.toggle).not.toHaveBeenCalled();
});

it("isolates guest/pending/account sources and retains only mode/primary on session end", async () => {
  const { store } = await createBrowserStore();
  const personal = preferencesSchema.parse({
    themeMode: "dark",
    themePreset: "native-desk",
    tokens: {
      colors: { primary: "#108846" },
      typography: { rootFontSizePx: 20 },
      radius: { basePx: 0 },
      colorPolicy: { isGrayscaleEnabled: true },
    },
    layout: { isTabBarVisible: false },
    form: { hasColon: false },
  });
  store.applyAccountAppearance({
    id: "one",
    isPasswordSetupRequired: false,
    preferences: personal,
  });
  expect(store.getAppearanceSnapshot().preferences).toStrictEqual(personal);
  store.applyAccountAppearance(null);
  const guest = store.getAppearanceSnapshot().preferences;
  expect(guest).toStrictEqual(
    preferencesSchema.parse({ themeMode: "dark", tokens: { colors: { primary: "#108846" } } }),
  );
  store.applyAccountAppearance({
    id: "pending",
    isPasswordSetupRequired: true,
    preferences: personal,
  });
  expect(store.getAppearanceSnapshot().preferences).toStrictEqual(guest);
  store.applyAccountAppearance({
    id: "pending",
    isPasswordSetupRequired: false,
    preferences: personal,
  });
  expect(store.getAppearanceSnapshot().preferences).toStrictEqual(personal);
});

it("uses light/default fallback under storage/media denial and keeps cache contents allowlisted", async () => {
  const { store, writes } = await createBrowserStore(null, true, true);
  store.applyAccountAppearance({
    id: "one",
    isPasswordSetupRequired: false,
    preferences: DEFAULT_APPEARANCE,
  });
  expect(store.getAppearanceSnapshot().isDark).toBe(false);
  const cached = JSON.parse(writes.mock.calls.at(-1)?.[1] ?? "null");
  expect(Object.keys(cached).sort()).toStrictEqual(["brandColor", "css", "themeMode", "version"]);
  expect(cached.css).toStrictEqual(deriveColorCore(DEFAULT_BRAND_COLOR).css);
});

it("starts and stops system-mode observation without a listener under media denial", async () => {
  const { store, listeners } = await createBrowserStore(null, true, true);
  store.initializeAppearance();
  const stop = store.observeSystemTheme();
  expect(listeners.size).toBe(0);
  expect(stop).not.toThrow();
  expect(store.getAppearanceSnapshot().isDark).toBe(false);
});

it("observes system mode at one root and cleans up without changing the raw choice", async () => {
  const { store, listeners, media } = await createBrowserStore();
  store.initializeAppearance();
  const stop = store.observeSystemTheme();
  expect(listeners.size).toBe(1);
  media.matches = true;
  for (const listener of listeners) {
    listener();
  }
  await vi.waitFor(() => expect(store.getAppearanceSnapshot().isDark).toBe(true));
  expect(store.getAppearanceSnapshot().preferences.themeMode).toBe("system");
  stop();
  expect(listeners.size).toBe(0);
});

it("preserves snapshot identity on unchanged revalidation and retains recovery locks", async () => {
  const { store, writes } = await createBrowserStore();
  const account = { id: "one", isPasswordSetupRequired: false, preferences: DEFAULT_APPEARANCE };
  store.applyAccountAppearance(account);
  const before = store.getAppearanceSnapshot();
  const count = writes.mock.calls.length;
  store.applyAccountAppearance({ ...account, preferences: preferencesSchema.parse({}) });
  expect(store.getAppearanceSnapshot()).toBe(before);
  expect(writes.mock.calls.length).toBe(count);
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected operation");
  }
  store.rejectAppearanceChange(operation, DEFAULT_APPEARANCE, {
    kind: "unconfirmed",
    error: new Error("unknown"),
  });
  store.finishAppearanceChange(operation);
  const failed = store.getAppearanceSnapshot();
  store.applyAccountAppearance(account);
  expect(store.getAppearanceSnapshot()).toBe(failed);
  expect(store.beginAppearanceChange()).toBeUndefined();
});

it("retires stale operations at account changes and resolves a deferred OS mode on finish", async () => {
  const { store, media, listeners } = await createBrowserStore();
  store.applyAccountAppearance({
    id: "one",
    isPasswordSetupRequired: false,
    preferences: DEFAULT_APPEARANCE,
  });
  const stop = store.observeSystemTheme();
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected operation");
  }
  expect(store.beginAppearanceChange()).toBeUndefined();
  store.previewAppearance(operation, { tokens: { colors: { primary: "#108846" } } });
  media.matches = true;
  for (const listener of listeners) {
    listener();
  }
  expect(store.getAppearanceSnapshot().isDark).toBe(false);
  store.finishAppearanceChange(operation);
  expect(store.getAppearanceSnapshot().isDark).toBe(true);
  const old = store.beginAppearanceChange();
  if (!old) {
    throw new Error("Expected operation");
  }
  store.applyAccountAppearance({
    id: "two",
    isPasswordSetupRequired: false,
    preferences: DEFAULT_APPEARANCE,
  });
  store.previewAppearance(old, { themeMode: "light" });
  expect(store.isAppearanceChangeCurrent(old)).toBe(false);
  expect(store.getAppearanceSnapshot().preferences).toStrictEqual(DEFAULT_APPEARANCE);
  stop();
});
