import {
  APPEARANCE_CACHE_KEY,
  APPEARANCE_CACHE_VERSION,
  DEFAULT_APPEARANCE,
  DEFAULT_BRAND_COLORS,
  SYSTEM_THEME_QUERY,
} from "#/lib/constants/appearance.constants.ts";
import { readAppearanceCache } from "#/lib/schemas/appearance-cache.schema.ts";

import { deriveColorCore } from "./color-core.util.ts";

type BootstrapSettings = {
  key: string;
  version: number;
  systemQuery: string;
  defaults: {
    themeMode: typeof DEFAULT_APPEARANCE.themeMode;
    css: typeof DEFAULT_BRAND_COLORS.css;
  };
};

// No free variables: the compiled function is serialized into the head before React or stylesheet paint.
function applyInitialAppearance(
  settings: BootstrapSettings,
  readCache: typeof readAppearanceCache,
  derive: typeof deriveColorCore,
) {
  let preference = settings.defaults;
  try {
    const cached: unknown = JSON.parse(localStorage.getItem(settings.key) ?? "null");
    preference = readCache(cached, settings.version, derive) ?? preference;
  } catch {
    // Storage failures must still reach the system/default application below.
  }
  let isSystemDark = false;
  try {
    isSystemDark = matchMedia(settings.systemQuery).matches;
  } catch {
    // An engine without matchMedia uses the light fallback.
  }
  const isDark =
    preference.themeMode === "dark" || (preference.themeMode === "system" && isSystemDark);
  const root = document.documentElement;
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
  root.style.setProperty("--brand-light", preference.css.light);
  root.style.setProperty("--brand-light-foreground", preference.css.lightForeground);
  root.style.setProperty("--brand-dark", preference.css.dark);
  root.style.setProperty("--brand-dark-foreground", preference.css.darkForeground);
}

// Only build-time constants are interpolated; user-controlled cache data is parsed in the browser.
export function createAppearanceBootstrapScript() {
  const settings: BootstrapSettings = {
    key: APPEARANCE_CACHE_KEY,
    version: APPEARANCE_CACHE_VERSION,
    systemQuery: SYSTEM_THEME_QUERY,
    defaults: { themeMode: DEFAULT_APPEARANCE.themeMode, css: DEFAULT_BRAND_COLORS.css },
  };
  return `(${applyInitialAppearance.toString()})(${JSON.stringify(settings)},${readAppearanceCache.toString()},${deriveColorCore.toString()});`;
}
