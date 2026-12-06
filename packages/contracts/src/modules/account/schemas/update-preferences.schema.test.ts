import { expect, it } from "vite-plus/test";

import { DEFAULT_LAYOUT_PREFERENCES } from "#/modules/account/constants/preferences.constants.ts";

import {
  preferencesSchema,
  layoutPreferencesFieldsSchema,
  layoutPreferencesSchema,
  themePresetSchema,
  typographyFieldsSchema,
} from "./preferences.schema.ts";
import { updatePreferencesInputSchema } from "./update-preferences.schema.ts";

it("keeps patches sparse while completing account appearance defaults", () => {
  expect(updatePreferencesInputSchema.parse({ layout: { isTabBarVisible: false } })).toStrictEqual({
    layout: { isTabBarVisible: false },
  });
  expect(preferencesSchema.parse({})).toStrictEqual({
    themePreset: "tenon-original",
    themeMode: "system",
    tokens: {
      colors: {
        primary: "#245fd4",
        info: "#0284c7",
        success: "#108846",
        warning: "#d97706",
        error: "#dc2626",
      },
      colorPolicy: {
        isColorRecommendationEnabled: true,
        isInfoFollowingPrimary: true,
        isGrayscaleEnabled: false,
      },
      typography: { rootFontSizePx: null, font: null },
      radius: { basePx: 10 },
    },
    components: {
      watermark: { isEnabled: false, text: "Tenon", hasAccountName: false, hasTime: false },
    },
    form: {},
    layout: DEFAULT_LAYOUT_PREFERENCES,
  });
  // Stored layouts from before a field existed read its default.
  expect(layoutPreferencesSchema.parse({ isTabBarVisible: false }).contentSurface).toBe("canvas");
  expect(layoutPreferencesSchema.parse({ tabMaxWidth: 120 }).tabMaxWidth).toBe(120);
  expect(layoutPreferencesSchema.parse({ tabMaxWidth: 320 }).tabMaxWidth).toBe(320);
});

it("defaults page transitions to fade and preserves canonical and legacy IDs without rewriting", () => {
  const transitions = [
    "none",
    "fade",
    "slide",
    "push",
    "zoom",
    "iris",
    "wipe",
    "bands",
    "stack",
    "flow",
    "chop",
    "random",
    "fade-up",
    "fade-scale",
  ];
  expect(transitions).toHaveLength(14);
  expect(layoutPreferencesFieldsSchema.shape.pageTransition.options).toStrictEqual(transitions);
  expect(DEFAULT_LAYOUT_PREFERENCES.pageTransition).toBe("fade");
  expect(preferencesSchema.parse({}).layout.pageTransition).toBe("fade");
  expect(layoutPreferencesSchema.parse({ isTabBarVisible: false }).pageTransition).toBe("fade");
  for (const pageTransition of transitions) {
    const input = { layout: { pageTransition } };
    const before = structuredClone(input);
    expect(updatePreferencesInputSchema.parse(input)).toStrictEqual(input);
    expect(preferencesSchema.parse(input).layout.pageTransition).toBe(pageTransition);
    expect(input).toStrictEqual(before);
  }
  const invalid = [null, "unknown", "Fade", 0];
  expect(invalid).toHaveLength(4);
  for (const pageTransition of invalid) {
    expect(preferencesSchema.safeParse({ layout: { pageTransition } }).success).toBe(false);
    expect(updatePreferencesInputSchema.safeParse({ layout: { pageTransition } }).success).toBe(
      false,
    );
  }
});

it("accepts the three listed fonts or null and reads a missing font as following the preset", () => {
  const fonts = ["geist", "manrope", "figtree"];
  expect(typographyFieldsSchema.shape.font.unwrap().options).toStrictEqual(fonts);
  for (const font of [...fonts, null]) {
    const input = { tokens: { typography: { font } } };
    expect(updatePreferencesInputSchema.parse(input)).toStrictEqual(input);
    expect(preferencesSchema.parse(input).tokens.typography.font).toBe(font);
  }
  expect(
    preferencesSchema.parse({ tokens: { typography: { rootFontSizePx: 16 } } }).tokens.typography,
  ).toStrictEqual({ rootFontSizePx: 16, font: null });
  const invalid = ["inter", "Geist", "", "mona-sans", 0];
  expect(invalid).toHaveLength(5);
  for (const font of invalid) {
    const input = { tokens: { typography: { font } } };
    expect(updatePreferencesInputSchema.safeParse(input).success).toBe(false);
    expect(preferencesSchema.safeParse(input).success).toBe(false);
  }
});

it("accepts exactly the four themes and six saved navigation modes independently of Form state", () => {
  expect(themePresetSchema.options).toStrictEqual([
    "tenon-original",
    "native-desk",
    "baseline",
    "enterprise-grid",
  ]);
  expect(layoutPreferencesFieldsSchema.shape.navigationMode.options).toStrictEqual([
    "vertical",
    "horizontal",
    "top-hybrid-header-first",
    "top-hybrid-sidebar-first",
    "vertical-mix",
    "vertical-hybrid-header-first",
  ]);
  for (const themePreset of themePresetSchema.options) {
    const patch = { themePreset, form: { requiredMark: "hidden", hasColon: false } };
    expect(updatePreferencesInputSchema.parse(patch)).toStrictEqual(patch);
  }
  const endpointPatch = {
    layout: {
      headerHeight: 80,
      sidebarExpandedWidth: 320,
      sidebarCollapsedWidth: 64,
      subpanelWidth: 200,
      tabHeight: 56,
      footerMinHeight: 96,
    },
    form: {
      layout: "inline",
      labelWidth: 240,
      labelAlign: "right",
      requiredMark: "tag",
      variant: "underlined",
      size: "large",
      labelWrap: "ellipsis",
      hasColon: false,
    },
    tokens: { typography: { rootFontSizePx: 20 }, radius: { basePx: 24 } },
  };
  expect(updatePreferencesInputSchema.parse(endpointPatch)).toStrictEqual(endpointPatch);
});

it("preserves sparse Form ownership, explicit false/equal values and deletion instructions", () => {
  const patch = { form: { hasColon: false, labelWidth: 112, size: null } };
  expect(updatePreferencesInputSchema.parse(patch)).toStrictEqual(patch);
  expect(
    preferencesSchema.parse({ form: { hasColon: false, labelWidth: 112 } }).form,
  ).toStrictEqual({
    hasColon: false,
    labelWidth: 112,
  });
  expect(preferencesSchema.parse({}).form).toStrictEqual({});
  expect(preferencesSchema.safeParse({ form: { size: null } }).success).toBe(false);
  const invalid = [
    { form: {} },
    { form: { hasColon: undefined } },
    { form: { other: true } },
    { form: { labelWidth: 79 } },
    { form: { labelWidth: 241 } },
    { form: { labelWidth: 113 } },
    { form: { labelWidth: 112.5 } },
    { form: null },
  ];
  expect(invalid).toHaveLength(8);
  for (const input of invalid) {
    expect(updatePreferencesInputSchema.safeParse(input).success).toBe(false);
  }
});

it("validates independent appearance inputs and saved frame bounds without adding patch defaults", () => {
  const patch = {
    themePreset: "baseline",
    layout: {
      tabHeight: null,
      headerHeight: 48,
      sidebarExpandedWidth: 200,
      sidebarCollapsedWidth: 96,
      subpanelWidth: 320,
      footerMinHeight: 32,
      isSubpanelPinned: false,
    },
    tokens: {
      typography: { rootFontSizePx: null },
      radius: { basePx: 0 },
      colorPolicy: { isGrayscaleEnabled: false },
    },
  };
  expect(updatePreferencesInputSchema.parse(patch)).toStrictEqual(patch);
  for (const radius of [0, 18, 24]) {
    expect(
      updatePreferencesInputSchema.parse({ tokens: { radius: { basePx: radius } } }),
    ).toStrictEqual({ tokens: { radius: { basePx: radius } } });
    expect(
      preferencesSchema.parse({ tokens: { radius: { basePx: radius } } }).tokens.radius.basePx,
    ).toBe(radius);
  }
  const invalid = [
    { tokens: { radius: { basePx: 1 } } },
    { tokens: { radius: { basePx: 26 } } },
    { tokens: { radius: { basePx: -2 } } },
    { tokens: { radius: { basePx: 1.5 } } },
    { tokens: { typography: { rootFontSizePx: 13 } } },
    { tokens: { typography: { rootFontSizePx: 20.5 } } },
    { themePreset: "precision" },
    { tokens: { colors: { info: "#ABCDEF" } } },
    { layout: { tabHeight: 27 } },
    { layout: { tabHeight: 29 } },
    { layout: { headerHeight: 50 } },
    { layout: { sidebarExpandedWidth: 201 } },
    { layout: { sidebarCollapsedWidth: 56 } },
    { layout: { subpanelWidth: 328 } },
    { layout: { footerMinHeight: 34 } },
    { components: { watermark: { text: "x".repeat(101) } } },
    { components: { watermark: { text: "1\n2\n3\n4" } } },
    { form: { hasColon: undefined }, tokens: { radius: { basePx: 2 } } },
    { tokens: { radius: { basePx: undefined } } },
  ];
  expect(invalid).toHaveLength(19);
  for (const input of invalid) {
    expect(updatePreferencesInputSchema.safeParse(input).success).toBe(false);
  }
  // Astral characters count as one Unicode code point, and CRLF is one input line break.
  expect(
    updatePreferencesInputSchema.parse({ components: { watermark: { text: "😀".repeat(100) } } }),
  ).toStrictEqual({ components: { watermark: { text: "😀".repeat(100) } } });
  expect(
    updatePreferencesInputSchema.parse({ components: { watermark: { text: "1\r\n2\r\n3" } } })
      .components?.watermark?.text,
  ).toBe("1\r\n2\r\n3");
});

it("rejects empty, unknown, null and malformed writes without filling omitted keys", () => {
  const inputs = [
    {},
    { layout: {} },
    { userId: "other", themeMode: "dark" },
    { layout: { unknown: true } },
    { themeMode: null },
    { tokens: { colors: { primary: "#ABCDEF" } } },
    { tokens: { colors: { primary: "#fff" } } },
    { layout: null },
    { themeMode: "auto" },
    { layout: { tabMaxWidth: 119 } },
    { layout: { tabMaxWidth: 321 } },
    { layout: { tabMaxWidth: 201 } },
    { layout: { tabMaxWidth: 200.5 } },
    { layout: { tabStyle: "unknown" } },
    { layout: { pageTransition: "unknown" } },
    { layout: { contentSurface: "card" } },
  ];
  expect(inputs).toHaveLength(16);
  for (const input of inputs) {
    expect(updatePreferencesInputSchema.safeParse(input).success).toBe(false);
  }
  for (const themeMode of ["light", "dark", "system"]) {
    expect(updatePreferencesInputSchema.parse({ themeMode })).toStrictEqual({ themeMode });
  }
  for (const tabStyle of ["browser", "solid", "underline"]) {
    expect(updatePreferencesInputSchema.parse({ layout: { tabStyle } })).toStrictEqual({
      layout: { tabStyle },
    });
  }
  for (const contentSurface of ["canvas", "panel"]) {
    expect(updatePreferencesInputSchema.parse({ layout: { contentSurface } })).toStrictEqual({
      layout: { contentSurface },
    });
  }
});

it("rejects removed flat keys and empty nested groups rather than silently aliasing them", () => {
  const invalid = [
    { brandColor: "#108846" },
    { themeProfile: "baseline" },
    { fontSize: 16 },
    { radius: 0 },
    { tokens: {} },
    { tokens: { colors: {} } },
    { tokens: { colors: { primary: undefined } } },
    { components: {} },
    { components: { watermark: {} } },
    { tokens: { colors: { primary: "#108846", unknown: true } } },
  ];
  expect(invalid).toHaveLength(10);
  for (const input of invalid) {
    expect(updatePreferencesInputSchema.safeParse(input).success).toBe(false);
  }
  expect(
    updatePreferencesInputSchema.parse({ tokens: { colors: { primary: "#108846" } } }),
  ).toStrictEqual({ tokens: { colors: { primary: "#108846" } } });
});
