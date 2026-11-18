import { runInNewContext } from "node:vm";

import { expect, it } from "vite-plus/test";

import { APPEARANCE_CACHE_VERSION } from "#/lib/constants/appearance.constants.ts";
import { readAppearanceCache } from "#/lib/schemas/appearance-cache.schema.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import { DEFAULT_BRAND_COLOR } from "@tenon/contracts/schemas";

import { createAppearanceBootstrapScript } from "./appearance-bootstrap.util.ts";

// Execute the emitted script before React against browser globals, including blocked storage.
function runBootstrap(cache: unknown, isSystemDark: boolean, isStorageBlocked = false) {
  const properties = new Map<string, string>();
  const classes = new Set<string>();
  const style = {
    colorScheme: "",
    setProperty: (name: string, value: string) => properties.set(name, value),
  };
  runInNewContext(createAppearanceBootstrapScript(), {
    document: {
      documentElement: {
        dataset: {},
        classList: {
          toggle: (name: string, value: boolean) =>
            value ? classes.add(name) : classes.delete(name),
        },
        style,
      },
    },
    localStorage: {
      getItem: () => {
        if (isStorageBlocked) {
          throw new Error("Blocked storage");
        }
        return typeof cache === "string" ? cache : JSON.stringify(cache);
      },
    },
    matchMedia: () => ({ matches: isSystemDark }),
  });
  return { style, properties, classes };
}

it("applies validated nondefault colours and the chosen mode before hydration", () => {
  const colors = deriveColorCore("#ce2854");
  const cache = {
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "dark",
    brandColor: "#ce2854",
    css: colors.css,
  };
  expect(readAppearanceCache(cache, APPEARANCE_CACHE_VERSION, deriveColorCore)).toBeDefined();
  const result = runBootstrap(cache, false);
  expect(result.classes.has("dark")).toBe(true);
  expect(result.style.colorScheme).toBe("dark");
  expect(Object.fromEntries(result.properties)).toMatchObject({
    "--tn-brand-solid-light": colors.css.light,
    "--tn-brand-on-solid-light": colors.css.lightForeground,
    "--tn-brand-solid-dark": colors.css.dark,
    "--tn-brand-on-solid-dark": colors.css.darkForeground,
  });
  expect(result.properties.get("--tn-font-family")).toBe('"Geist Variable"');
  expect(result.properties.get("--tn-float-gap")).toBe("12px");
  expect(result.properties.get("--radius")).toBe("10px");
  expect(runBootstrap({ ...cache, themeMode: "light" }, true).classes.has("dark")).toBe(false);
  expect(runBootstrap({ ...cache, themeMode: "system" }, true).classes.has("dark")).toBe(true);
});

it("rejects invalid caches consistently and still applies default system dark when storage fails", () => {
  const valid = {
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "light",
    brandColor: "#245fd4",
    css: deriveColorCore(DEFAULT_BRAND_COLOR).css,
  };
  const invalid = [
    null,
    "{",
    {},
    { ...valid, version: 1 },
    { ...valid, themeMode: "auto" },
    { ...valid, brandColor: "#ABCDEF" },
    { ...valid, css: { ...valid.css, light: "red; background:url(test)" } },
    { ...valid, css: { ...valid.css, light: "oklch(1.5 0 0)" } },
    { ...valid, css: { ...valid.css, dark: "oklch(0.7 Infinity 0)" } },
    { ...valid, css: { ...valid.css, dark: "oklch(0.7 0.2 361)" } },
    { ...valid, extra: true },
  ];
  expect(invalid).toHaveLength(11);
  for (const cache of invalid) {
    expect(readAppearanceCache(cache, APPEARANCE_CACHE_VERSION, deriveColorCore)).toBeUndefined();
    const result = runBootstrap(cache, true);
    expect(result.classes.has("dark")).toBe(true);
    expect(result.properties.get("--tn-brand-solid-light")).toBe(
      deriveColorCore(DEFAULT_BRAND_COLOR).css.light,
    );
  }
  expect(runBootstrap(valid, true, true).classes.has("dark")).toBe(true);
  expect(runBootstrap(null, false).style.colorScheme).toBe("light");
});

it("migrates validv2 originals while ignoring obsolete CSS and rejects forgedv3 correspondence", () => {
  const legacy = {
    version: 2,
    themeMode: "light",
    brandColor: "#171717",
    css: { light: "stale", dark: "stale" },
  };
  const result = runBootstrap(legacy, true);
  expect(result.classes.has("dark")).toBe(false);
  expect(result.properties.get("--tn-brand-solid-light")).toBe(
    deriveColorCore("#171717").css.light,
  );
  const forged = {
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "light",
    brandColor: "#171717",
    css: deriveColorCore(DEFAULT_BRAND_COLOR).css,
  };
  expect(readAppearanceCache(forged, APPEARANCE_CACHE_VERSION, deriveColorCore)).toBeUndefined();
  expect(runBootstrap(forged, true).classes.has("dark")).toBe(true);
});

it("accepts a v3 cache entry written before the solver derived role slots", () => {
  // Written by main at 6be9735; a changed canonical css value would reject every stored entry.
  const cached = {
    version: 3,
    themeMode: "dark",
    brandColor: "#245fd4",
    css: {
      light: "oklch(0.51923595 0.19068165 262.045273)",
      lightForeground: "oklch(0.98500000 0.00000000 0.000000)",
      dark: "oklch(0.73502758 0.13662633 262.045273)",
      darkForeground: "oklch(0.20000000 0.04000000 262.045273)",
    },
  };
  expect(readAppearanceCache(cached, APPEARANCE_CACHE_VERSION, deriveColorCore)).toBeDefined();
  const result = runBootstrap(cached, false);
  expect(result.classes.has("dark")).toBe(true);
  expect(result.properties.get("--tn-brand-solid-dark")).toBe(cached.css.dark);
});
