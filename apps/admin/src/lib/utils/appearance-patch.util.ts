import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-profile.constants.ts";
import { mergeConfigLeaves } from "#/lib/utils/tenon-config.util.ts";
import { preferencesSchema, updatePreferencesInputSchema } from "@tenon/contracts/schemas";
import type { Preferences, ThemePresetId, UpdatePreferencesInput } from "@tenon/contracts/schemas";

// Only Form null deletes; nullable root size and tab height remain real saved values.
export function applyAppearancePatch(
  before: Preferences,
  patch: UpdatePreferencesInput,
): Preferences {
  const merged = mergeConfigLeaves(before, patch);
  // Undefined Form leaves are omissions, as on the server; null removes the saved leaf.
  const form = Object.fromEntries(
    Object.entries(mergeConfigLeaves(before.form, patch.form ?? {})).filter(
      ([_key, value]) => value !== null,
    ),
  );
  return preferencesSchema.parse({ ...merged, form });
}
// Queue accumulation retains null deletion instructions until their full acknowledgement.
export function mergeAppearancePatches(
  before: UpdatePreferencesInput | undefined,
  patch: UpdatePreferencesInput,
): UpdatePreferencesInput {
  return updatePreferencesInputSchema.parse(mergeConfigLeaves(before ?? {}, patch));
}
// Eight logical choices belong to a preset, its font returning to the preset's own; independent
// personal settings remain untouched.
export function getThemePresetPatch(themePreset: ThemePresetId): UpdatePreferencesInput {
  const preset = TENON_THEME_PRESETS[themePreset];
  return {
    themePreset,
    tokens: {
      colors: { ...DEFAULT_APPEARANCE.tokens.colors, primary: preset.tokens.colors.primary },
      typography: { font: null },
      radius: { basePx: preset.tokens.radius.basePx },
    },
  };
}
// Reset clears sparse Form intent instead of saving resolved presentation defaults.
export function getPreferencesResetPatch(): UpdatePreferencesInput {
  return {
    ...DEFAULT_APPEARANCE,
    form: {
      layout: null,
      labelWidth: null,
      labelAlign: null,
      requiredMark: null,
      variant: null,
      size: null,
      labelWrap: null,
      hasColon: null,
    },
  };
}
