import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { THEME_PROFILES } from "#/lib/constants/theme-profile.constants.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import type { Appearance, ThemeProfile, UpdatePreferencesInput } from "@tenon/contracts/schemas";

// Null deletes only a personal Form override; nullable font/height remain ordinary saved values.
export function applyAppearancePatch(
  before: Appearance,
  patch: UpdatePreferencesInput,
): Appearance {
  const form: Record<string, unknown> = { ...before.form };
  for (const [key, value] of Object.entries(patch.form ?? {})) {
    if (value === null) {
      delete form[key];
    } else if (value !== undefined) {
      form[key] = value;
    }
  }
  return appearanceSchema.parse({
    ...before,
    ...patch,
    layout: { ...before.layout, ...patch.layout },
    form,
  });
}

// Accumulation retains trailing deletion intent until acknowledgement, instead of storing null.
export function mergeAppearancePatches(
  before: UpdatePreferencesInput | undefined,
  patch: UpdatePreferencesInput,
): UpdatePreferencesInput {
  const merged: UpdatePreferencesInput = {
    ...before,
    ...patch,
    layout: { ...before?.layout, ...patch.layout },
    form: { ...before?.form, ...patch.form },
  };
  if (Object.keys(merged.layout ?? {}).length === 0) {
    delete merged.layout;
  }
  if (Object.keys(merged.form ?? {}).length === 0) {
    delete merged.form;
  }
  return merged;
}

// A complete theme replaces only its finite appearance bundle and keeps every independent preference.
export function getThemePresetPatch(themeProfile: ThemeProfile): UpdatePreferencesInput {
  const profile = THEME_PROFILES[themeProfile];
  return {
    themeProfile,
    brandColor: profile.brandColor,
    radius: profile.radius,
    infoColor: DEFAULT_APPEARANCE.infoColor,
    successColor: DEFAULT_APPEARANCE.successColor,
    warningColor: DEFAULT_APPEARANCE.warningColor,
    errorColor: DEFAULT_APPEARANCE.errorColor,
  };
}

// Reset removes personal Form intent rather than freezing project defaults into account overrides.
export function getAppearanceResetPatch(): UpdatePreferencesInput {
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
