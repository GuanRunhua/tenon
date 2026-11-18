import { expect, it } from "vite-plus/test";

import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { updatePreferencesInputSchema } from "@tenon/contracts/schemas";

import {
  applyAppearancePatch,
  getPreferencesResetPatch,
  getThemePresetPatch,
  mergeAppearancePatches,
} from "./appearance-patch.util.ts";

it("retains explicit equal/default/false intent and deletes only requested Form leaves", () => {
  const explicit = applyAppearancePatch(DEFAULT_APPEARANCE, {
    form: { size: "medium", hasColon: false, labelWidth: 112 },
  });
  expect(explicit.form).toStrictEqual({ size: "medium", hasColon: false, labelWidth: 112 });
  expect(applyAppearancePatch(explicit, { form: { size: null } }).form).toStrictEqual({
    hasColon: false,
    labelWidth: 112,
  });
  expect(
    applyAppearancePatch(explicit, {
      layout: { tabHeight: null },
      tokens: { typography: { rootFontSizePx: null } },
    }).form,
  ).toStrictEqual(explicit.form);
  // Undefined is omission, as on the server; only null removes a saved leaf.
  expect(
    applyAppearancePatch(explicit, { form: { size: undefined, hasColon: true } }).form,
  ).toStrictEqual({ size: "medium", hasColon: true, labelWidth: 112 });
  expect(
    mergeAppearancePatches({ form: { size: null, hasColon: false } }, { form: { size: "medium" } }),
  ).toStrictEqual({ form: { size: "medium", hasColon: false } });
  expect(
    mergeAppearancePatches({ form: { size: "medium" } }, { form: { size: null } }),
  ).toStrictEqual({ form: { size: null } });
});

it("applies one complete bundle without changing independent saved intent, and reset clears all personal leaves", () => {
  const before = applyAppearancePatch(DEFAULT_APPEARANCE, {
    themeMode: "dark",
    form: { layout: "inline", size: "large" },
    layout: { tabStyle: "underline", tabMaxWidth: 248, pageTransition: "fade-scale" },
    tokens: {
      typography: { rootFontSizePx: 20, font: "figtree" },
      colorPolicy: {
        isColorRecommendationEnabled: false,
        isInfoFollowingPrimary: false,
        isGrayscaleEnabled: true,
      },
    },
    components: { watermark: { text: "Workspace" } },
  });
  const patch = getThemePresetPatch("baseline");
  expect(updatePreferencesInputSchema.safeParse(patch).success).toBe(true);
  const after = applyAppearancePatch(before, patch);
  expect(after.tokens.colors.primary).toBe("#171717");
  expect(after.themePreset).toBe("baseline");
  expect(after.layout).toStrictEqual(before.layout);
  expect(after.layout.pageTransition).toBe("fade-scale");
  expect(after.form).toStrictEqual(before.form);
  // The preset returns the font to its own; root text size stays personal.
  expect(after.tokens.typography).toStrictEqual({ rootFontSizePx: 20, font: null });
  expect(after.themeMode).toBe("dark");
  expect(after.tokens.colorPolicy.isColorRecommendationEnabled).toBe(false);
  expect(after.tokens.colorPolicy.isInfoFollowingPrimary).toBe(false);
  expect(after.components.watermark.text).toBe("Workspace");
  const reset = getPreferencesResetPatch();
  expect(reset.layout?.pageTransition).toBe("fade");
  expect(Object.values(reset.form ?? {})).toHaveLength(8);
  expect(updatePreferencesInputSchema.safeParse(reset).success).toBe(true);
  expect(applyAppearancePatch(after, reset)).toStrictEqual(DEFAULT_APPEARANCE);
  expect(applyAppearancePatch(before, reset)).toStrictEqual(DEFAULT_APPEARANCE);
});
