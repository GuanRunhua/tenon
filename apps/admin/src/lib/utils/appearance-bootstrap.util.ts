import {
  APPEARANCE_CACHE_KEY,
  APPEARANCE_CACHE_VERSION,
  DEFAULT_APPEARANCE,
  SYSTEM_THEME_QUERY,
} from "#/lib/constants/appearance.constants.ts";
import { readAppearanceCache } from "#/lib/schemas/appearance-cache.schema.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import type { TenonConfig } from "#/lib/types/tenon-config.types.ts";

import { getTenonConfigCss } from "./tenon-config-dom.util.ts";
import { DEFAULT_TENON_CONFIG, deriveConfigColors } from "./tenon-config.util.ts";

type BootstrapSettings = {
  key: string;
  version: number;
  systemQuery: string;
  themeMode: typeof DEFAULT_APPEARANCE.themeMode;
  config: TenonConfig;
};

// No free variables: this compiled function runs before React, using the Provider's finite mapper.
function applyInitialAppearance(
  settings: BootstrapSettings,
  readCache: typeof readAppearanceCache,
  derive: typeof deriveColorCore,
  deriveRoles: typeof deriveConfigColors,
  getCss: typeof getTenonConfigCss,
) {
  let preference = {
    themeMode: settings.themeMode,
    brandColor: settings.config.tokens.colors.primary,
  };
  try {
    preference =
      readCache(
        JSON.parse(localStorage.getItem(settings.key) ?? "null"),
        settings.version,
        derive,
      ) ?? preference;
  } catch {
    /* Storage denial still reaches the system/default application. */
  }
  let isSystemDark = false;
  try {
    isSystemDark = matchMedia(settings.systemQuery).matches;
  } catch {
    /* Match the runtime light fallback when media is unavailable. */
  }
  const isDark =
    preference.themeMode === "dark" || (preference.themeMode === "system" && isSystemDark);
  const config = settings.config;
  config.themeMode = isDark ? "dark" : "light";
  config.tokens.colors.primary = preference.brandColor;
  const root = document.documentElement;
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = config.themeMode;
  root.dataset.tenonConfig = "";
  for (const [name, value] of Object.entries(getCss(config, deriveRoles(config, derive)))) {
    root.style.setProperty(name, value);
  }
}

// Only static finite defaults enter the script; permitted raw browser memory is parsed at execution.
export function createAppearanceBootstrapScript() {
  const settings: BootstrapSettings = {
    key: APPEARANCE_CACHE_KEY,
    version: APPEARANCE_CACHE_VERSION,
    systemQuery: SYSTEM_THEME_QUERY,
    themeMode: DEFAULT_APPEARANCE.themeMode,
    config: DEFAULT_TENON_CONFIG,
  };
  return `(${applyInitialAppearance.toString()})(${JSON.stringify(settings)},${readAppearanceCache.toString()},${deriveColorCore.toString()},${deriveConfigColors.toString()},${getTenonConfigCss.toString()});`;
}
