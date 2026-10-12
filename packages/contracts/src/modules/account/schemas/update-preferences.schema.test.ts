import { expect, it } from "vite-plus/test";

import {
  DEFAULT_APPEARANCE_OPTIONS,
  DEFAULT_LAYOUT_PREFERENCES,
} from "#/modules/account/constants/preferences.constants.ts";

import {
  appearanceSchema,
  layoutPreferencesFieldsSchema,
  layoutPreferencesSchema,
  themeProfileSchema,
} from "./preferences.schema.ts";
import { updatePreferencesInputSchema } from "./update-preferences.schema.ts";

it("keeps patches sparse while completing account appearance defaults", () => {
  expect(updatePreferencesInputSchema.parse({ layout: { tabs: false } })).toStrictEqual({
    layout: { tabs: false },
  });
  expect(appearanceSchema.parse({})).toStrictEqual({
    themeMode: "system",
    brandColor: "#245fd4",
    ...DEFAULT_APPEARANCE_OPTIONS,
    form: {},
    layout: DEFAULT_LAYOUT_PREFERENCES,
  });
  // Stored layouts from before a field existed read its default.
  expect(layoutPreferencesSchema.parse({ tabs: false }).contentSurface).toBe("canvas");
  expect(layoutPreferencesSchema.parse({ tabMaxWidth: 120 }).tabMaxWidth).toBe(120);
  expect(layoutPreferencesSchema.parse({ tabMaxWidth: 320 }).tabMaxWidth).toBe(320);
});

it("accepts exactly the four themes and six saved navigation modes independently of Form state", () => {
  expect(themeProfileSchema.options).toStrictEqual([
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
  for (const themeProfile of themeProfileSchema.options) {
    const patch = { themeProfile, form: { requiredMark: "hidden", hasColon: false } };
    expect(updatePreferencesInputSchema.parse(patch)).toStrictEqual(patch);
  }
  const endpointPatch = {
    fontSize: 20,
    radius: 24,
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
  };
  expect(updatePreferencesInputSchema.parse(endpointPatch)).toStrictEqual(endpointPatch);
});

it("preserves sparse Form ownership, explicit false/equal values and deletion instructions", () => {
  const patch = { form: { hasColon: false, labelWidth: 112, size: null } };
  expect(updatePreferencesInputSchema.parse(patch)).toStrictEqual(patch);
  expect(appearanceSchema.parse({ form: { hasColon: false, labelWidth: 112 } }).form).toStrictEqual(
    {
      hasColon: false,
      labelWidth: 112,
    },
  );
  expect(appearanceSchema.parse({}).form).toStrictEqual({});
  expect(appearanceSchema.safeParse({ form: { size: null } }).success).toBe(false);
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
    fontSize: null,
    radius: 0,
    isGrayscaleEnabled: false,
    themeProfile: "baseline",
    layout: {
      tabHeight: null,
      headerHeight: 48,
      sidebarExpandedWidth: 200,
      sidebarCollapsedWidth: 96,
      subpanelWidth: 320,
      footerMinHeight: 32,
      isSubpanelPinned: false,
    },
  };
  expect(updatePreferencesInputSchema.parse(patch)).toStrictEqual(patch);
  for (const radius of [0, 18, 24]) {
    expect(updatePreferencesInputSchema.parse({ radius })).toStrictEqual({ radius });
    expect(appearanceSchema.parse({ radius }).radius).toBe(radius);
  }
  const invalid = [
    { radius: 1 },
    { radius: 26 },
    { radius: -2 },
    { radius: 1.5 },
    { fontSize: 13 },
    { fontSize: 20.5 },
    { themeProfile: "precision" },
    { infoColor: "#ABCDEF" },
    { layout: { tabHeight: 27 } },
    { layout: { tabHeight: 29 } },
    { layout: { headerHeight: 50 } },
    { layout: { sidebarExpandedWidth: 201 } },
    { layout: { sidebarCollapsedWidth: 56 } },
    { layout: { subpanelWidth: 328 } },
    { layout: { footerMinHeight: 34 } },
    { watermarkText: "x".repeat(101) },
    { watermarkText: "1\n2\n3\n4" },
    { form: { hasColon: undefined }, radius: 2 },
    { radius: undefined },
  ];
  expect(invalid).toHaveLength(19);
  for (const input of invalid) {
    expect(updatePreferencesInputSchema.safeParse(input).success).toBe(false);
  }
  // Astral characters count as one Unicode code point, and CRLF is one input line break.
  expect(updatePreferencesInputSchema.parse({ watermarkText: "😀".repeat(100) })).toStrictEqual({
    watermarkText: "😀".repeat(100),
  });
  expect(updatePreferencesInputSchema.parse({ watermarkText: "1\r\n2\r\n3" }).watermarkText).toBe(
    "1\r\n2\r\n3",
  );
});

it("rejects empty, unknown, null and malformed writes without filling omitted keys", () => {
  const inputs = [
    {},
    { layout: {} },
    { userId: "other", themeMode: "dark" },
    { layout: { unknown: true } },
    { themeMode: null },
    { brandColor: "#ABCDEF" },
    { brandColor: "#fff" },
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
  for (const pageTransition of ["none", "fade", "fade-up", "fade-scale"]) {
    expect(updatePreferencesInputSchema.parse({ layout: { pageTransition } })).toStrictEqual({
      layout: { pageTransition },
    });
  }
  for (const contentSurface of ["canvas", "panel"]) {
    expect(updatePreferencesInputSchema.parse({ layout: { contentSurface } })).toStrictEqual({
      layout: { contentSurface },
    });
  }
});
