import { expect, it } from "vite-plus/test";

import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { updatePreferencesInputSchema } from "@tenon/contracts/schemas";

import {
  applyAppearancePatch,
  getAppearanceResetPatch,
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
    applyAppearancePatch(explicit, { fontSize: null, layout: { tabHeight: null } }).form,
  ).toStrictEqual(explicit.form);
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
    fontSize: 20,
    isColorRecommendationEnabled: false,
    isInfoFollowingPrimary: false,
    isGrayscaleEnabled: true,
    watermarkText: "Workspace",
    form: { layout: "inline", size: "large" },
    layout: { tabStyle: "underline", tabMaxWidth: 248 },
  });
  const patch = getThemePresetPatch("baseline");
  expect(updatePreferencesInputSchema.safeParse(patch).success).toBe(true);
  const after = applyAppearancePatch(before, patch);
  expect(after.brandColor).toBe("#171717");
  expect(after.themeProfile).toBe("baseline");
  expect(after.layout).toStrictEqual(before.layout);
  expect(after.form).toStrictEqual(before.form);
  expect(after.fontSize).toBe(20);
  expect(after.themeMode).toBe("dark");
  expect(after.isColorRecommendationEnabled).toBe(false);
  expect(after.isInfoFollowingPrimary).toBe(false);
  expect(after.watermarkText).toBe("Workspace");
  const reset = getAppearanceResetPatch();
  expect(Object.values(reset.form ?? {})).toHaveLength(8);
  expect(updatePreferencesInputSchema.safeParse(reset).success).toBe(true);
  expect(applyAppearancePatch(after, reset)).toStrictEqual(DEFAULT_APPEARANCE);
});
