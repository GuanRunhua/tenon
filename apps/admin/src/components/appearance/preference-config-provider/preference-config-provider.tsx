import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { getAppearanceSnapshot, observeSystemTheme } from "#/lib/instances/appearance.instance.ts";
import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-profile.constants.ts";
import { resolveTenonConfig } from "#/lib/utils/tenon-config.util.ts";

// Application composition owns preference selection and device observation; the kit sees values.
export function PreferenceConfigProvider({ children }: { children: ReactNode }) {
  const subscribed = {
    preferences: usePreferences((state) => state.preferences),
    isDark: usePreferences((state) => state.isDark),
  };
  // Hydration reads Zustand's server snapshot; its first controlled commit must use initialized memory.
  const source = typeof window === "undefined" ? subscribed : getAppearanceSnapshot();
  const { preferences, isDark } = source;
  const config = useMemo(
    () =>
      resolveTenonConfig(TENON_THEME_PRESETS[preferences.themePreset], {
        themeMode: isDark ? "dark" : "light",
        tokens: preferences.tokens,
        components: preferences.components,
        layout: preferences.layout,
        form: preferences.form,
      }),
    [preferences, isDark],
  );
  useEffect(observeSystemTheme, []);
  return <TenonConfigProvider config={config}>{children}</TenonConfigProvider>;
}
