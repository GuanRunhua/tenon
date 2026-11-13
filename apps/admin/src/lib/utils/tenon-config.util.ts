import { LOADING_DELAY_MS } from "#/components/feedback/loading/constants/loading.constants.ts";
import { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";
import { TENON_ORIGINAL_THEME_PRESET } from "#/lib/theme-profiles/tenon-original/tenon-original.constants.ts";
import type {
  TenonConfig,
  TenonConfigInput,
  TenonThemePreset,
  TenonConfigSnapshot,
} from "#/lib/types/tenon-config.types.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { deriveColorCore } from "./color-core.util.ts";

const personalDefaults = preferencesSchema.parse({});
const defaults = {
  themeMode: "light",
  tokens: {
    ...personalDefaults.tokens,
    ...TENON_ORIGINAL_THEME_PRESET.tokens,
    colors: personalDefaults.tokens.colors,
    colorPolicy: { ...personalDefaults.tokens.colorPolicy, isNeutralInverted: false },
    typography: { ...personalDefaults.tokens.typography, fontFamily: '"Geist Variable"' },
  },
  components: {
    alert: { isIconFilled: true, isSurfaceEmphasized: false, isTitleColored: false },
    chrome: { rounding: "floating", border: "transparent" },
    heading: { size: "2xl", weight: 600, letterSpacingEm: -0.025 },
    table: {
      loadingDelayMs: LOADING_DELAY_MS,
      card: { radius: "default", border: "default", elevation: "default" },
      toolbar: { surface: "default", hasDivider: false },
      header: { surface: "default" },
      cell: { hasEndDivider: false },
    },
    chart: { loadingDelayMs: LOADING_DELAY_MS },
    dialog: {
      variant: "plain",
      content: { radiusFactor: "default", elevation: "default" },
      header: { density: "default", surface: "default" },
      body: { padding: "default" },
      group: { variant: "default" },
      footer: { surface: "default", buttons: "default" },
    },
    menu: { paddingRem: 0.25, radiusFactor: 1 },
    watermark: personalDefaults.components.watermark,
  },
  layout: personalDefaults.layout,
  form: {},
};

// Only defined leaves override; null, false and zero retain their declared meanings.
export function mergeConfigLeaves(before: object, patch: object): Record<string, unknown> {
  const result: Record<string, unknown> = { ...before };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      continue;
    }
    const previous = result[key];
    result[key] =
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      previous !== null &&
      typeof previous === "object" &&
      !Array.isArray(previous)
        ? mergeConfigLeaves(previous, value)
        : value;
  }
  return result;
}

// Preset data and ordinary supplied values share one finite validated rendering contract.
export function resolveTenonConfig(
  preset: TenonThemePreset,
  overrides: TenonConfigInput = {},
): TenonConfig {
  return tenonConfigSchema.parse(mergeConfigLeaves(mergeConfigLeaves(defaults, preset), overrides));
}
export const DEFAULT_TENON_CONFIG = resolveTenonConfig({});

// Paired derivation stays private to DOM application; public reads select the configured mode.
export function deriveConfigColors(config: TenonConfig, derive = deriveColorCore) {
  const { colors, materials, colorPolicy } = config.tokens;
  const options = {
    isNeutralInverted: colorPolicy.isNeutralInverted,
    isRecommendationEnabled: colorPolicy.isColorRecommendationEnabled,
    isGrayscaleEnabled: colorPolicy.isGrayscaleEnabled,
    surfaces: {
      light: Object.values(materials.light),
      dark: Object.values(materials.dark),
      lightPanel: materials.light.panel,
      darkPanel: materials.dark.panel,
    },
  };
  const semantic = { ...options, tintAlpha: { light: 0.1, dark: 0.2 } };
  const primary = derive(colors.primary, options);
  return {
    primary,
    info: colorPolicy.isInfoFollowingPrimary ? primary : derive(colors.info, semantic),
    success: derive(colors.success, { ...semantic, statusRole: "success" }),
    warning: derive(colors.warning, semantic),
    error: derive(colors.error, { ...semantic, statusRole: "error" }),
  };
}

// Derived outputs are a read-only facade, never accepted as config or personal input.
export function getTenonConfigSnapshot(config: TenonConfig): TenonConfigSnapshot {
  const roles = deriveConfigColors(config);
  const read = (role: typeof roles.primary) =>
    Object.freeze({
      actualHex: role.actual[config.themeMode],
      recommendedHex: role.recommended,
      isAdjusted: role.isAdjusted[config.themeMode],
    });
  return {
    ...config,
    derived: Object.freeze({
      colors: Object.freeze({
        primary: read(roles.primary),
        info: read(roles.info),
        success: read(roles.success),
        warning: read(roles.warning),
        error: read(roles.error),
      }),
    }),
  };
}
