import { z } from "zod";

import { APPEARANCE_CACHE_VERSION } from "#/lib/constants/appearance.constants.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import type { ThemeMode } from "@tenon/contracts/schemas";

type AppearanceCache = {
  themeMode: ThemeMode;
  brandColor: string;
  version: number;
  css: ReturnType<typeof deriveColorCore>["css"];
};

// No closures: bootstrap uses this same correspondence check, including safe legacy raw migration.
export function readAppearanceCache(
  value: unknown,
  version: number,
  derive: typeof deriveColorCore,
): AppearanceCache | undefined {
  if (
    typeof value !== "object" ||
    value === null ||
    Object.keys(value).length !== 4 ||
    !("version" in value) ||
    (value.version !== version && value.version !== 2) ||
    !("themeMode" in value) ||
    (value.themeMode !== "light" && value.themeMode !== "dark" && value.themeMode !== "system") ||
    !("brandColor" in value) ||
    typeof value.brandColor !== "string" ||
    !/^#[0-9a-f]{6}$/.test(value.brandColor) ||
    !("css" in value)
  ) {
    return undefined;
  }
  const canonical = derive(value.brandColor).css;
  if (value.version === version) {
    const css = value.css;
    if (
      typeof css !== "object" ||
      css === null ||
      Object.keys(css).length !== 4 ||
      !("light" in css) ||
      css.light !== canonical.light ||
      !("lightForeground" in css) ||
      css.lightForeground !== canonical.lightForeground ||
      !("dark" in css) ||
      css.dark !== canonical.dark ||
      !("darkForeground" in css) ||
      css.darkForeground !== canonical.darkForeground
    ) {
      return undefined;
    }
  }
  return { version, themeMode: value.themeMode, brandColor: value.brandColor, css: canonical };
}

// The current write format is strict; legacy handling is confined to the explicit read boundary.
export const appearanceCacheSchema = z.custom<AppearanceCache>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    "version" in value &&
    value.version === APPEARANCE_CACHE_VERSION &&
    readAppearanceCache(value, APPEARANCE_CACHE_VERSION, deriveColorCore) !== undefined,
);
