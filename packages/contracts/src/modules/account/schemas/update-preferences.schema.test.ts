import { expect, it } from "vite-plus/test";

import { appearanceSchema, layoutPreferencesSchema } from "./preferences.schema.ts";
import { updatePreferencesInputSchema } from "./update-preferences.schema.ts";

it("keeps patches sparse while completing account appearance defaults", () => {
  expect(updatePreferencesInputSchema.parse({ layout: { tabs: false } })).toStrictEqual({
    layout: { tabs: false },
  });
  expect(appearanceSchema.parse({})).toStrictEqual({
    themeMode: "system",
    brandColor: "#245fd4",
    layout: {
      tabs: true,
      tabStyle: "browser",
      breadcrumb: true,
      pageTransition: "fade-up",
      tabMaxWidth: 200,
      contentSurface: "canvas",
    },
  });
  // Stored layouts from before a field existed read its default.
  expect(layoutPreferencesSchema.parse({ tabs: false }).contentSurface).toBe("canvas");
  expect(layoutPreferencesSchema.parse({ tabMaxWidth: 120 }).tabMaxWidth).toBe(120);
  expect(layoutPreferencesSchema.parse({ tabMaxWidth: 320 }).tabMaxWidth).toBe(320);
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
