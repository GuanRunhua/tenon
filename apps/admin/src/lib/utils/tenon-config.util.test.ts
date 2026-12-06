import { expect, it } from "vite-plus/test";

import { LOADING_DELAY_MS } from "#/components/feedback/loading/constants/loading.constants.ts";
import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-preset.constants.ts";
import type { TenonConfigInput } from "#/lib/types/tenon-config.types.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

import { getTenonConfigCss } from "./tenon-config-dom.util.ts";
import {
  DEFAULT_TENON_CONFIG,
  resolveTenonConfig,
  deriveConfigColors,
  getTenonConfigSnapshot,
} from "./tenon-config.util.ts";

it("resolves page-transition aliases only in rendering copies and keeps direct config compatible", () => {
  expect(DEFAULT_TENON_CONFIG.layout.pageTransition).toBe("fade");
  const aliases = [
    ["fade-up", "slide"],
    ["fade-scale", "zoom"],
  ] as const;
  expect(aliases).toHaveLength(2);
  for (const [pageTransition, effective] of aliases) {
    const raw = preferencesSchema.parse({ layout: { pageTransition, isTabBarVisible: false } });
    const before = structuredClone(raw);
    const config = resolveTenonConfig({}, { layout: raw.layout });
    const canonical: Exclude<LayoutPreferences["pageTransition"], "fade-up" | "fade-scale"> =
      config.layout.pageTransition;
    expect(canonical).toBe(effective);
    expect(config.layout.pageTransition).toBe(effective);
    expect(config.layout.isTabBarVisible).toBe(false);
    expect(raw).toStrictEqual(before);
    const direct = { layout: { pageTransition } } satisfies TenonConfigInput;
    expect(resolveTenonConfig({}, direct).layout.pageTransition).toBe(effective);
    expect(direct.layout.pageTransition).toBe(pageTransition);
  }
  const canonical = [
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
  ] as const;
  expect(canonical).toHaveLength(12);
  for (const pageTransition of canonical) {
    const direct = { layout: { pageTransition } } satisfies TenonConfigInput;
    expect(resolveTenonConfig({}, direct).layout.pageTransition).toBe(pageTransition);
  }
  expect(
    resolveTenonConfig({}, { layout: { pageTransition: undefined } }).layout.pageTransition,
  ).toBe("fade");
});

it("inherits the shared table loading delay and preserves finite nonnegative overrides", () => {
  expect(DEFAULT_TENON_CONFIG.components.table.loadingDelayMs).toBe(LOADING_DELAY_MS);
  expect(
    resolveTenonConfig({}, { components: { table: { loadingDelayMs: undefined } } }).components
      .table.loadingDelayMs,
  ).toBe(LOADING_DELAY_MS);
  expect(
    resolveTenonConfig(
      { components: { table: { loadingDelayMs: 700 } } },
      { components: { table: { loadingDelayMs: undefined } } },
    ).components.table.loadingDelayMs,
  ).toBe(700);
  const delays = [0, 125.5, 900];
  expect(delays).toHaveLength(3);
  for (const loadingDelayMs of delays) {
    expect(
      resolveTenonConfig({}, { components: { table: { loadingDelayMs } } }).components.table
        .loadingDelayMs,
    ).toBe(loadingDelayMs);
  }
  const invalid = [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  expect(invalid).toHaveLength(4);
  for (const loadingDelayMs of invalid) {
    expect(() => resolveTenonConfig({}, { components: { table: { loadingDelayMs } } })).toThrow(
      /./,
    );
  }
});

it("gives charts the shared loading delay with the same nonnegative overrides as tables", () => {
  expect(DEFAULT_TENON_CONFIG.components.chart.loadingDelayMs).toBe(LOADING_DELAY_MS);
  expect(
    resolveTenonConfig({}, { components: { chart: { loadingDelayMs: 0 } } }).components.chart
      .loadingDelayMs,
  ).toBe(0);
  // The two leaves are independent.
  expect(
    resolveTenonConfig({}, { components: { table: { loadingDelayMs: 700 } } }).components.chart
      .loadingDelayMs,
  ).toBe(LOADING_DELAY_MS);
  expect(() => resolveTenonConfig({}, { components: { chart: { loadingDelayMs: -1 } } })).toThrow(
    /./,
  );
});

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
    layout: { isTabBarVisible: false },
    form: {
      hasColon: false,
      labelWidth: 0,
      select: { virtual: true },
      upload: { maxFileCount: 0, maxFileSize: null, concurrency: 1 },
    },
  });
  expect(config.tokens.typography.fontFamily).toBe('"Mona Sans VF"');
  expect(config.tokens.radius.basePx).toBe(0);
  expect(config.layout.isTabBarVisible).toBe(false);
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
  const snapshot = getTenonConfigSnapshot(changed, deriveConfigColors(changed));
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
