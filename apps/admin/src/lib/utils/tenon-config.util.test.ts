import { expect, it } from "vite-plus/test";

import { TENON_THEME_PRESETS } from "#/lib/constants/theme-profile.constants.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { getTenonConfigCss } from "./tenon-config-dom.util.ts";
import {
  resolveTenonConfig,
  deriveConfigColors,
  getTenonConfigSnapshot,
} from "./tenon-config.util.ts";

it("renders each finite preset identically as a direct config without selection identity", () => {
  const presets = Object.values(TENON_THEME_PRESETS);
  expect(presets).toHaveLength(4);
  for (const preset of presets) {
    const configured = resolveTenonConfig(preset);
    const direct = resolveTenonConfig({}, configured);
    expect(direct).toStrictEqual(configured);
    expect(getTenonConfigCss(direct, deriveConfigColors(direct))).toStrictEqual(
      getTenonConfigCss(configured, deriveConfigColors(configured)),
    );
    expect(direct).not.toHaveProperty("themePreset");
  }
});
it("merges defined leaves, preserves raw intent and derives changed actual materials without an ID", () => {
  const raw = preferencesSchema.parse({
    tokens: { colors: { primary: "#108846" } },
    form: { hasColon: false },
  });
  const before = structuredClone(raw);
  const config = resolveTenonConfig(TENON_THEME_PRESETS["native-desk"], {
    tokens: {
      ...raw.tokens,
      radius: { basePx: 0 },
      typography: { rootFontSizePx: null, fontFamily: undefined },
      colorPolicy: { isInfoFollowingPrimary: false },
    },
    layout: { tabs: false },
    form: {
      hasColon: false,
      labelWidth: 0,
      select: { virtual: true },
      upload: { maxFileCount: 0, maxFileSize: null, concurrency: 1 },
    },
  });
  expect(config.tokens.typography.fontFamily).toBe('"Mona Sans VF"');
  expect(config.tokens.radius.basePx).toBe(0);
  expect(config.layout.tabs).toBe(false);
  expect(config.form).toMatchObject({
    hasColon: false,
    labelWidth: 0,
    select: { virtual: true },
    upload: { maxFileCount: 0, maxFileSize: null },
  });
  expect(raw).toStrictEqual(before);
  const changed = resolveTenonConfig(
    {},
    {
      ...config,
      tokens: {
        ...config.tokens,
        materials: { light: { panel: [0.6, 0, 0] } },
      },
    },
  );
  expect(changed.tokens.colors).toStrictEqual(config.tokens.colors);
  expect(deriveConfigColors(changed).primary.css).not.toStrictEqual(
    deriveConfigColors(config).primary.css,
  );
  const snapshot = getTenonConfigSnapshot(changed);
  expect(snapshot.derived.colors.primary.actualHex).toBe(
    deriveConfigColors(changed).primary.actual.light,
  );
  expect(Object.isFrozen(snapshot.derived.colors.primary)).toBe(true);
});
it("validates shared bounds and passes the developer Form declaration through", () => {
  expect(() => resolveTenonConfig({}, { tokens: { radius: { basePx: 3 } } })).toThrow(/./);
  expect(() => resolveTenonConfig({}, { tokens: { typography: { rootFontSizePx: 13 } } })).toThrow(
    /./,
  );
  // TenonFormConfig and its provider own Form semantics, as for local declarations.
  expect(resolveTenonConfig({}, { form: { upload: { concurrency: 0 } } }).form).toStrictEqual({
    upload: { concurrency: 0 },
  });
  expect(
    resolveTenonConfig(
      {},
      {
        form: {
          labelWidth: "auto",
          description: { type: "tooltip", position: "control-inline-end" },
          cascader: { showSearch: false },
          checkboxGroup: { orientation: "horizontal" },
          radioGroup: { optionStyle: "segment" },
          date: { format: "yyyy-MM-dd", timeZone: "UTC" },
        },
      },
    ).form,
  ).toMatchObject({ labelWidth: "auto", cascader: { showSearch: false } });
  expect(resolveTenonConfig({}, { form: { labelWidth: 113 } }).form.labelWidth).toBe(113);
});
