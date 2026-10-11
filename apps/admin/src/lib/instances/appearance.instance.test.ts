import { afterEach, expect, it, vi } from "vite-plus/test";

import {
  APPEARANCE_CACHE_VERSION,
  DEFAULT_APPEARANCE,
  DEFAULT_BRAND_COLORS,
} from "#/lib/constants/appearance.constants.ts";

// Modules are reloaded between browser roots; no production reset or test-only injection API is needed.
async function createBrowserStore(
  cache: unknown = null,
  isSystemDark = false,
  hasStorageFailure = false,
) {
  vi.resetModules();
  const values = new Map<string, string>();
  const listeners = new Set<() => void>();
  const media = {
    matches: isSystemDark,
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  };
  const dataset: Record<string, string> = {};
  const root = {
    dataset,
    classList: { toggle: vi.fn<(name: string, value: boolean) => void>() },
    style: {
      colorScheme: "",
      fontSize: "",
      setProperty: (key: string, value: string) => values.set(key, value),
      removeProperty(key: string) {
        values.delete(key);
        if (key === "font-size") {
          this.fontSize = "";
        }
      },
    },
  };
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("window", { matchMedia: () => media });
  const writeCache = vi.fn<(name: string, value: string) => void>(() => {
    if (hasStorageFailure) {
      throw new Error("blocked");
    }
  });
  vi.stubGlobal("localStorage", {
    getItem: () => {
      if (hasStorageFailure) {
        throw new Error("blocked");
      }
      return JSON.stringify(cache);
    },
    setItem: writeCache,
  });
  const store = await import("./appearance.instance.ts");
  return { store, values, root, listeners, media, writeCache };
}

afterEach(() => vi.unstubAllGlobals());

it("does not read browser globals or share client state during server rendering", async () => {
  vi.resetModules();
  const store = await import("./appearance.instance.ts");
  store.applyAccountAppearance({
    id: "server",
    isPasswordSetupRequired: false,
    appearance: { ...DEFAULT_APPEARANCE, themeMode: "dark" },
  });
  expect(store.getAppearanceSnapshot()).toBe(store.getServerAppearanceSnapshot());
  expect(store.getServerAppearanceSnapshot().appearance).toStrictEqual(DEFAULT_APPEARANCE);
});

it("retains guest and pending-setup browser choices, applies account defaults and clears another account's layout", async () => {
  const { store } = await createBrowserStore({
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "dark",
    brandColor: "#245fd4",
    css: DEFAULT_BRAND_COLORS.css,
  });
  store.applyAccountAppearance(null);
  expect(store.getAppearanceSnapshot().isDark).toBe(true);
  const pending = { id: "pending", isPasswordSetupRequired: true, appearance: DEFAULT_APPEARANCE };
  store.applyAccountAppearance(pending);
  store.applyAccountAppearance(pending);
  expect(store.getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  store.applyAccountAppearance({ ...pending, isPasswordSetupRequired: false });
  expect(store.getAppearanceSnapshot().appearance).toStrictEqual(DEFAULT_APPEARANCE);
  store.applyAccountAppearance({
    id: "second",
    isPasswordSetupRequired: false,
    appearance: {
      ...DEFAULT_APPEARANCE,
      themeMode: "dark",
      layout: { ...DEFAULT_APPEARANCE.layout, tabs: false },
    },
  });
  store.applyAccountAppearance(null);
  expect(store.getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  expect(store.getAppearanceSnapshot().appearance.layout).toStrictEqual(DEFAULT_APPEARANCE.layout);
});

it("protects a preview against same-account revalidation and drops stale operations on account switches", async () => {
  const { store } = await createBrowserStore();
  const account = { id: "one", isPasswordSetupRequired: false, appearance: DEFAULT_APPEARANCE };
  store.applyAccountAppearance(account);
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected an operation");
  }
  store.previewAppearance(operation, { themeMode: "dark" });
  expect(store.beginAppearanceChange()).toBeUndefined();
  store.applyAccountAppearance(account);
  expect(store.getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  store.applyAccountAppearance({ ...account, id: "two" });
  store.previewAppearance(operation, { brandColor: "#ffffff" });
  store.finishAppearanceChange(operation);
  expect(store.getAppearanceSnapshot().appearance).toStrictEqual(DEFAULT_APPEARANCE);
  expect(store.isAppearanceChangeCurrent(operation)).toBe(false);
});

it("locks unconfirmed writes but permits retry after an explicit rejection", async () => {
  const { store } = await createBrowserStore();
  store.applyAccountAppearance(null);
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected an operation");
  }
  store.previewAppearance(operation, { themeMode: "dark" });
  store.rejectAppearanceChange(operation, DEFAULT_APPEARANCE, {
    kind: "rejected",
    error: new Error("Rejected"),
  });
  store.finishAppearanceChange(operation);
  const retry = store.beginAppearanceChange();
  if (!retry) {
    throw new Error("Expected retry after rejection");
  }
  store.rejectAppearanceChange(retry, DEFAULT_APPEARANCE, {
    kind: "unconfirmed",
    error: new Error("Lost response"),
  });
  store.finishAppearanceChange(retry);
  expect(store.getAppearanceSnapshot().appearance).toStrictEqual(DEFAULT_APPEARANCE);
  expect(store.beginAppearanceChange()).toBeUndefined();
});

it("defaults blocked storage to system mode and shares/cleans one system listener", async () => {
  const { store, media, listeners } = await createBrowserStore(null, true, true);
  store.applyAccountAppearance(null);
  expect(store.getAppearanceSnapshot().isDark).toBe(true);
  const listener = vi.fn<() => void>();
  const offA = store.subscribeAppearance(listener);
  const offB = store.subscribeAppearance(() => {});
  expect(listeners.size).toBe(1);
  media.matches = false;
  for (const onChange of listeners) {
    onChange();
  }
  await vi.waitFor(() => expect(store.getAppearanceSnapshot().isDark).toBe(false));
  expect(store.getAppearanceSnapshot().appearance.themeMode).toBe("system");
  expect(listener).toHaveBeenCalled();
  expect(store.getAppearanceSnapshot()).toBe(store.getAppearanceSnapshot());
  offA();
  expect(listeners.size).toBe(1);
  offB();
  expect(listeners.size).toBe(0);
});

it("keeps the same snapshot and browser cache on unchanged account revalidation", async () => {
  const { store, root, writeCache } = await createBrowserStore();
  const account = { id: "stable", isPasswordSetupRequired: false, appearance: DEFAULT_APPEARANCE };
  store.applyAccountAppearance(account);
  const current = store.getAppearanceSnapshot();
  const writes = writeCache.mock.calls.length;
  root.classList.toggle.mockClear();
  const listener = vi.fn<() => void>();
  const unsubscribe = store.subscribeAppearance(listener);
  store.applyAccountAppearance({
    ...account,
    appearance: { ...account.appearance, layout: { ...account.appearance.layout } },
  });
  expect(store.getAppearanceSnapshot()).toBe(current);
  expect(writeCache).toHaveBeenCalledTimes(writes);
  expect(root.classList.toggle).not.toHaveBeenCalled();
  expect(listener).not.toHaveBeenCalled();
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected a theme operation");
  }
  store.previewAppearance(operation, { themeMode: "dark" });
  expect(store.getAppearanceSnapshot().colors).toBe(current.colors);
  store.finishAppearanceChange(operation);
  unsubscribe();
});

it("keeps the runtime usable when the OS media API is unavailable", async () => {
  const { store } = await createBrowserStore();
  vi.stubGlobal("window", {});
  expect(() => store.applyAccountAppearance(null)).not.toThrow();
  expect(store.getAppearanceSnapshot().appearance.themeMode).toBe("system");
  expect(store.getAppearanceSnapshot().isDark).toBe(false);
  const unsubscribe = store.subscribeAppearance(() => {});
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected a theme operation");
  }
  store.previewAppearance(operation, { themeMode: "dark" });
  expect(store.getAppearanceSnapshot().isDark).toBe(true);
  store.finishAppearanceChange(operation);
  expect(() => unsubscribe()).not.toThrow();
});

it("resolves a system change that arrived during an appearance operation when it finishes", async () => {
  const { store, media, listeners } = await createBrowserStore();
  store.applyAccountAppearance(null);
  const unsubscribe = store.subscribeAppearance(() => {});
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected an appearance operation");
  }
  media.matches = true;
  for (const listener of listeners) {
    listener();
  }
  expect(store.getAppearanceSnapshot().isDark).toBe(false);
  store.finishAppearanceChange(operation);
  expect(store.getAppearanceSnapshot().isDark).toBe(true);
  unsubscribe();
});

it.each(["unconfirmed", "completion"] as const)(
  "preserves a %s recovery lock across unchanged account revalidation",
  async (kind) => {
    const { store, root, writeCache } = await createBrowserStore();
    const account = {
      id: "locked",
      isPasswordSetupRequired: false,
      appearance: DEFAULT_APPEARANCE,
    };
    store.applyAccountAppearance(account);
    const operation = store.beginAppearanceChange();
    if (!operation) {
      throw new Error("Expected a theme operation");
    }
    store.rejectAppearanceChange(operation, account.appearance, {
      kind,
      error: new Error("Reload required"),
    });
    store.finishAppearanceChange(operation);
    const locked = store.getAppearanceSnapshot();
    const writes = writeCache.mock.calls.length;
    root.classList.toggle.mockClear();
    store.applyAccountAppearance({ ...account, appearance: { ...account.appearance } });
    expect(store.getAppearanceSnapshot()).toBe(locked);
    expect(store.getAppearanceSnapshot().failure?.kind).toBe(kind);
    expect(store.beginAppearanceChange()).toBeUndefined();
    expect(writeCache).toHaveBeenCalledTimes(writes);
    expect(root.classList.toggle).not.toHaveBeenCalled();
  },
);

it("clears every account-only effect and caches only canonical Original-policy primary", async () => {
  const { store, root, values, writeCache } = await createBrowserStore();
  const appearance = {
    ...DEFAULT_APPEARANCE,
    themeProfile: "native-desk" as const,
    brandColor: "#171717",
    fontSize: 14,
    radius: 0,
    isGrayscaleEnabled: true,
    isInfoFollowingPrimary: false,
    infoColor: "#ff00ff",
    isColorRecommendationEnabled: false,
    form: { size: "large" as const },
  };
  store.applyAccountAppearance({ id: "owner", isPasswordSetupRequired: false, appearance });
  expect(root.dataset.appearanceProfile).toBe("native-desk");
  expect(values.get("--radius")).toBe("0px");
  expect(root.style.fontSize).toBe("14px");
  const cache = JSON.parse(writeCache.mock.calls.at(-1)?.[1] ?? "null");
  expect(Object.keys(cache).sort()).toStrictEqual(["brandColor", "css", "themeMode", "version"]);
  const { deriveBrandColors } = await import("#/lib/utils/brand-color.util.ts");
  expect(cache.css).toStrictEqual(deriveBrandColors("#171717").css);
  store.applyAccountAppearance(null);
  const guest = store.getAppearanceSnapshot().appearance;
  expect(guest).toStrictEqual({ ...DEFAULT_APPEARANCE, brandColor: "#171717" });
  expect(root.dataset.appearanceProfile).toBe("tenon-original");
  expect(root.dataset.grayscale).toBe("false");
  expect(root.style.fontSize).toBe("");
  expect(values.get("--radius")).toBe("10px");
});

it("recomputes same-primary colours when profile surfaces change without replacing the operation owner", async () => {
  const { store, values } = await createBrowserStore();
  store.applyAccountAppearance({
    id: "owner",
    isPasswordSetupRequired: false,
    appearance: DEFAULT_APPEARANCE,
  });
  const before = store.getAppearanceSnapshot();
  const operation = store.beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected operation");
  }
  store.previewAppearance(operation, { themeProfile: "enterprise-grid" });
  const after = store.getAppearanceSnapshot();
  expect(after.roles).not.toBe(before.roles);
  expect(after.appearance.brandColor).toBe(before.appearance.brandColor);
  expect(values.get("--theme-muted-light")).toBe("oklch(0.935 0.004 165)");
  expect(store.isAppearanceChangeCurrent(operation)).toBe(true);
  store.finishAppearanceChange(operation);
});
