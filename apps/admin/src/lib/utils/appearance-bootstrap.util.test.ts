import { runInNewContext } from "node:vm";

import { expect, it } from "vite-plus/test";

import {
  APPEARANCE_CACHE_VERSION,
  DEFAULT_BRAND_COLORS,
} from "#/lib/constants/appearance.constants.ts";
import { appearanceCacheSchema } from "#/lib/schemas/appearance-cache.schema.ts";

import { createAppearanceBootstrapScript } from "./appearance-bootstrap.util.ts";
import { deriveBrandColors } from "./brand-color.util.ts";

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
  const colors = deriveBrandColors("#ce2854");
  const cache = {
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "dark",
    brandColor: "#ce2854",
    css: colors.css,
  };
  expect(appearanceCacheSchema.safeParse(cache).success).toBe(true);
  const result = runBootstrap(cache, false);
  expect(result.classes.has("dark")).toBe(true);
  expect(result.style.colorScheme).toBe("dark");
  expect(Object.fromEntries(result.properties)).toMatchObject({
    "--brand-light": colors.css.light,
    "--brand-light-foreground": colors.css.lightForeground,
    "--brand-dark": colors.css.dark,
    "--brand-dark-foreground": colors.css.darkForeground,
  });
  expect(result.properties.get("--appearance-font")).toBe('"Geist Variable"');
  expect(result.properties.get("--float-gap")).toBe("12px");
  expect(result.properties.get("--radius")).toBe("10px");
  expect(runBootstrap({ ...cache, themeMode: "light" }, true).classes.has("dark")).toBe(false);
  expect(runBootstrap({ ...cache, themeMode: "system" }, true).classes.has("dark")).toBe(true);
});

it("rejects invalid caches consistently and still applies default system dark when storage fails", () => {
  const valid = {
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "light",
    brandColor: "#245fd4",
    css: DEFAULT_BRAND_COLORS.css,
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
    expect(appearanceCacheSchema.safeParse(cache).success).toBe(false);
    const result = runBootstrap(cache, true);
    expect(result.classes.has("dark")).toBe(true);
    expect(result.properties.get("--brand-light")).toBe(DEFAULT_BRAND_COLORS.css.light);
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
  expect(result.properties.get("--brand-light")).toBe(deriveBrandColors("#171717").css.light);
  const forged = {
    version: APPEARANCE_CACHE_VERSION,
    themeMode: "light",
    brandColor: "#171717",
    css: DEFAULT_BRAND_COLORS.css,
  };
  expect(appearanceCacheSchema.safeParse(forged).success).toBe(false);
  expect(runBootstrap(forged, true).classes.has("dark")).toBe(true);
});
