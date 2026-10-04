import { z } from "zod";

import { APPEARANCE_CACHE_VERSION } from "#/lib/constants/appearance.constants.ts";
import type { deriveBrandColors } from "#/lib/utils/brand-color.util.ts";
import type { Appearance } from "@tenon/contracts/schemas";

type AppearanceCache = Pick<Appearance, "themeMode" | "brandColor"> & {
  version: typeof APPEARANCE_CACHE_VERSION;
  css: ReturnType<typeof deriveBrandColors>["css"];
};

// This self-contained validator is also embedded in the prerendered shell, without Zod or colour math.
export function isAppearanceCache(value: unknown, version: number): value is AppearanceCache {
  if (
    typeof value !== "object" ||
    value === null ||
    Object.keys(value).length !== 4 ||
    !("version" in value) ||
    value.version !== version ||
    !("themeMode" in value) ||
    !["light", "dark", "system"].some((mode) => mode === value.themeMode) ||
    !("brandColor" in value) ||
    typeof value.brandColor !== "string" ||
    !/^#[0-9a-f]{6}$/.test(value.brandColor) ||
    !("css" in value)
  ) {
    return false;
  }
  const css = value.css;
  if (
    typeof css !== "object" ||
    css === null ||
    Object.keys(css).length !== 4 ||
    !("light" in css) ||
    !("lightForeground" in css) ||
    !("dark" in css) ||
    !("darkForeground" in css)
  ) {
    return false;
  }
  return [css.light, css.lightForeground, css.dark, css.darkForeground].every((color) => {
    if (typeof color !== "string") {
      return false;
    }
    const parts = /^oklch\((\d+(?:\.\d+)?) (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)\)$/.exec(color);
    if (!parts) {
      return false;
    }
    const lightness = Number(parts[1]);
    const chroma = Number(parts[2]);
    const hue = Number(parts[3]);
    return (
      Number.isFinite(lightness) &&
      lightness >= 0 &&
      lightness <= 1 &&
      Number.isFinite(chroma) &&
      chroma >= 0 &&
      chroma <= 0.5 &&
      Number.isFinite(hue) &&
      hue >= 0 &&
      hue <= 360
    );
  });
}

export const appearanceCacheSchema = z.custom<AppearanceCache>((value) =>
  isAppearanceCache(value, APPEARANCE_CACHE_VERSION),
);
