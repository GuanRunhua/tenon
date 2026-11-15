import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";

import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-profile.constants.ts";
import { SHADCN_MODE_VALUES } from "#/lib/theme/theme.constants.ts";
import {
  DEFAULT_TENON_CONFIG,
  deriveConfigColors,
  resolveTenonConfig,
} from "#/lib/utils/tenon-config.util.ts";

import { deriveColorCore } from "./color-core.util.ts";

const PRESETS = Object.values(TENON_THEME_PRESETS);
const CONFIGS = PRESETS.flatMap((preset) =>
  [true, false].flatMap((isColorRecommendationEnabled) =>
    [true, false].flatMap((isGrayscaleEnabled) =>
      [true, false].flatMap((isNeutralInverted) =>
        [true, false].map((isInfoFollowingPrimary) =>
          resolveTenonConfig(preset, {
            tokens: {
              colorPolicy: {
                isColorRecommendationEnabled,
                isGrayscaleEnabled,
                isNeutralInverted,
                isInfoFollowingPrimary,
              },
            },
          }),
        ),
      ),
    ),
  ),
);

it("preserves every legacy role field across the existing presets and policy combinations", () => {
  expect(PRESETS).toHaveLength(4);
  expect(CONFIGS).toHaveLength(64);
  const legacy = CONFIGS.map((config) => {
    const roles = deriveConfigColors(config);
    // The Info fallback (Q40) changes which seed Info takes, not what the solver derives from a
    // seed; Info is read as it was assigned before, so the hash covers each seed's legacy output.
    const assigned = {
      ...roles,
      info: config.tokens.colorPolicy.isInfoFollowingPrimary ? roles.primary : roles.info,
    };
    return Object.fromEntries(
      Object.entries(assigned).map(
        ([name, { roleSlots: _roleSlots, selected: _selected, selectedEdge: _edge, ...role }]) => [
          name,
          role,
        ],
      ),
    );
  });
  // Recorded from the unchanged solver at base973ac99 before adding status tiers.
  expect(createHash("sha256").update(JSON.stringify(legacy)).digest("hex")).toBe(
    "3e1263f2f317022b9a0faa9478de8d5108f451479e77bde3d9ab7490d90a664b",
  );
});

it("derives in-gamut readable slots under the actual grayscale filter and source-chroma policies", () => {
  for (const config of CONFIGS) {
    for (const role of Object.values(deriveConfigColors(config))) {
      checkSlots(role.roleSlots, config.tokens.colorPolicy.isGrayscaleEnabled);
    }
  }
  const seeds = ["#000000", "#ffffff", "#808080", "#ffff00", "#00ffff", "#ff00ff", "#ea580c"];
  expect(seeds).toHaveLength(7);
  for (const seed of seeds) {
    for (const isRecommendationEnabled of [false, true]) {
      for (const isGrayscaleEnabled of [false, true]) {
        checkSlots(
          deriveColorCore(seed, {
            isRecommendationEnabled,
            isGrayscaleEnabled,
            statusRole: "error",
          }).roleSlots,
          isGrayscaleEnabled,
        );
      }
    }
  }
});

it("meets the contrast and separation minimums on every preset and extreme seed", () => {
  const seeds = ["#000000", "#ffffff", "#171717", "#ffff00"];
  expect(seeds).toHaveLength(4);
  const configs = PRESETS.flatMap((preset) => [
    resolveTenonConfig(preset),
    ...seeds.flatMap((seed) =>
      [
        { primary: seed },
        { info: seed },
        { success: seed },
        { warning: seed },
        { error: seed },
      ].map((colors) =>
        resolveTenonConfig(preset, {
          tokens: { colors, colorPolicy: { isInfoFollowingPrimary: !("info" in colors) } },
        }),
      ),
    ),
  ]);
  expect(configs).toHaveLength(84);
  const fallbacks: string[] = [];
  for (const config of configs) {
    const roles = deriveConfigColors(config);
    const label = JSON.stringify(config.tokens.colors);
    for (const mode of MODES) {
      const materials = config.tokens.materials[mode];
      const page = [materials.background, materials.card].map((color) =>
        readColor(`oklch(${color.join(" ")})`),
      );
      for (const [name, role] of Object.entries(roles)) {
        const slots = role.roleSlots[mode];
        const color = (slot: keyof typeof slots) => readColor(slots[slot]);
        const at = `${label} ${name} ${mode}`;
        for (const css of Object.values(slots)) {
          for (const channel of readColor(css)) {
            expect(channel, `${at} gamut ${css}`).toBeGreaterThanOrEqual(-0.000001);
            expect(channel, `${at} gamut ${css}`).toBeLessThanOrEqual(1.000001);
          }
        }
        for (const surface of ["surface", "surface-strong"] as const) {
          expect(
            contrast(color("fg"), color(surface)),
            `${at} fg ${surface}`,
          ).toBeGreaterThanOrEqual(4.6);
        }
        for (const [text, surface, floor] of [
          ["fg-muted", "surface", 4.6],
          ["fg-muted-strong", "surface-strong", 4.6],
          ["icon", "surface", 3.1],
          ["icon-strong", "surface-strong", 3.1],
        ] as const) {
          expect(
            contrast(color(text), color(surface)),
            `${at} ${text} on ${surface}`,
          ).toBeGreaterThanOrEqual(floor);
        }
        for (const solid of ["solid", "solid-hover", "solid-active"] as const) {
          expect(
            contrast(color("on-solid"), color(solid)),
            `${at} ${solid}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        for (const background of page) {
          expect(contrast(color("fg"), background), `${at} fg on page`).toBeGreaterThanOrEqual(4.5);
        }
      }
      const { error, warning, primary } = roles;
      expect(
        getOklabDistance(error.roleSlots[mode].fg, warning.roleSlots[mode].fg),
        `${label} ${mode} error/warning fg`,
      ).toBeGreaterThanOrEqual(0.1);
      const selected = primary.selected[mode];
      for (const ink of [
        SHADCN_MODE_VALUES["--foreground"][mode],
        primary.roleSlots[mode].solid,
        primary.roleSlots[mode].fg,
      ]) {
        expect(
          contrast(readColor(ink), readColor(selected)),
          `${label} ${mode} ${ink} on selected`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      // No grey both stays ΔE 0.04 from a darker or tinted hover fill and keeps the brand fg at
      // 4.5:1; the solver then keeps the standard surface, and the brand edge (Q44) marks the row.
      const [, brandChroma] = readOklch(primary.roleSlots[mode].solid);
      if (brandChroma === 0 && selected === primary.roleSlots[mode].surface) {
        fallbacks.push(`${label} ${mode}`);
        continue;
      }
      for (const material of [materials.muted, materials.panel]) {
        expect(
          getOklabDistance(selected, `oklch(${material.join(" ")})`),
          `${label} ${mode} selected apart from ${material.join(" ")}`,
        ).toBeGreaterThanOrEqual(0.04);
      }
    }
  }
  // The three achromatic brand seeds in light mode on Native Desk and Enterprise Grid.
  expect(fallbacks).toHaveLength(6);
});

it("moves solid states away from the page, toward it near the far end, and yields chroma", () => {
  const steps = { light: -0.05, dark: 0.03 };
  for (const preset of PRESETS) {
    const { primary } = deriveConfigColors(resolveTenonConfig(preset));
    for (const mode of MODES) {
      const [lightness = 0, chroma = 0, hue] = readOklch(primary.roleSlots[mode].solid);
      // A near-black light solid or a near-white dark one moves toward the page instead (Q41).
      const isNearEnd = mode === "light" ? lightness < 0.3 : lightness > 0.9;
      const step = isNearEnd ? -steps[mode] : steps[mode];
      for (const [slot, level] of [
        ["solid-hover", 1],
        ["solid-active", 2],
      ] as const) {
        const [stateLightness = 0, stateChroma = 0, stateHue] = readOklch(
          primary.roleSlots[mode][slot],
        );
        expect(stateLightness).toBeCloseTo(lightness + step * level, 6);
        expect(stateChroma).toBeLessThanOrEqual(chroma);
        expect(stateHue).toBe(hue);
      }
    }
  }
});

it("keeps Info on primary unless the primary is achromatic or close to success (Q40)", () => {
  const configs = {
    "tenon-original": resolveTenonConfig(TENON_THEME_PRESETS["tenon-original"]),
    "native-desk": resolveTenonConfig(TENON_THEME_PRESETS["native-desk"]),
    baseline: resolveTenonConfig(TENON_THEME_PRESETS.baseline),
    "enterprise-grid": resolveTenonConfig(TENON_THEME_PRESETS["enterprise-grid"]),
  };
  for (const config of Object.values(configs)) {
    expect(config.tokens.colorPolicy.isInfoFollowingPrimary).toBe(true);
  }
  for (const id of ["tenon-original", "native-desk"] as const) {
    const roles = deriveConfigColors(configs[id]);
    expect(roles.info).toBe(roles.primary);
  }
  // Baseline's primary is achromatic; Enterprise Grid's primary is the success seed.
  for (const id of ["baseline", "enterprise-grid"] as const) {
    const { info, primary } = deriveConfigColors(configs[id]);
    expect(info.original).toBe(configs[id].tokens.colors.info);
    expect(info.original).not.toBe(primary.original);
  }
});

it("edges the selected fill with the brand solid only for an achromatic brand (Q44, D-817)", () => {
  const edges = Object.entries(TENON_THEME_PRESETS).map(([id, preset]) => {
    const { primary } = deriveConfigColors(resolveTenonConfig(preset));
    return [
      id,
      (["light", "dark"] as const).map((mode) =>
        primary.selectedEdge[mode] === primary.roleSlots[mode].solid
          ? "solid"
          : primary.selectedEdge[mode],
      ),
    ];
  });
  expect(Object.fromEntries(edges)).toStrictEqual({
    "tenon-original": ["transparent", "transparent"],
    "native-desk": ["transparent", "transparent"],
    baseline: ["solid", "solid"],
    "enterprise-grid": ["transparent", "transparent"],
  });
  for (const [seed, expected] of [
    ["#171717", "solid"],
    ["#ffffff", "solid"],
    ["#ffff00", "transparent"],
  ] as const) {
    const { primary } = deriveConfigColors(
      resolveTenonConfig({}, { tokens: { colors: { primary: seed } } }),
    );
    for (const mode of ["light", "dark"] as const) {
      expect(primary.selectedEdge[mode], `${seed} ${mode}`).toBe(
        expected === "solid" ? primary.roleSlots[mode].solid : "transparent",
      );
    }
  }
});

it("keeps seed authority, Info-follow-primary and the selected Error and Warning recipes", () => {
  const config = resolveTenonConfig(TENON_THEME_PRESETS["native-desk"]);
  const roles = deriveConfigColors(config);
  expect(roles.info).toBe(roles.primary);
  const custom = deriveConfigColors(
    resolveTenonConfig(config, {
      tokens: { colors: { warning: "#ea580c" }, colorPolicy: { isInfoFollowingPrimary: false } },
    }),
  );
  expect(custom.info.original).toBe(config.tokens.colors.info);
  expect(custom.warning.roleSlots).not.toStrictEqual(roles.warning.roleSlots);
  // Error's own seed output stays; only its text and icons move apart from the new warning.
  expect(custom.error.css).toStrictEqual(roles.error.css);
  for (const mode of ["light", "dark"] as const) {
    const error = roles.error.roleSlots[mode];
    expect(error["fg-muted"]).toBe(error["fg-muted-strong"]);
    expect(readColor(error["fg-muted-strong"])[0]).toBeGreaterThan(0);
    expect(error["fg-muted-strong"]).toBe(
      `oklch(${mode === "light" ? "0.40000000" : "0.80000000"} 0.00000000 0.000000)`,
    );
    expect(error["surface-strong"]).not.toBe(error.surface);
    // Warning text keeps its seed hue, or turns toward yellow by at most 8° to stay apart from
    // error (Q43).
    const [, , warningHue = 0] = readOklch(roles.warning.css[mode]);
    const [, , fgHue = 0] = readOklch(roles.warning.roleSlots[mode].fg);
    const turn = Number((fgHue - warningHue).toFixed(6));
    expect(turn).toBeGreaterThanOrEqual(0);
    expect(turn).toBeLessThanOrEqual(8);
  }
  expect(() => deriveColorCore("#ABCDEF")).toThrow("Invalid canonical colour");
});

it("starts dark titles and icons from the role's strong dark colour and turns error and warning apart", () => {
  const slots = CONFIGS.map((config) =>
    Object.fromEntries(
      Object.entries(deriveConfigColors(config)).map(([name, { roleSlots, selected }]) => [
        name,
        { roleSlots, selected },
      ]),
    ),
  );
  // Re-recorded in phase 3 of the design token task, when role slots replaced the status tiers:
  // solid states, brand surfaces and selected, the error/warning separation and the Info fallback
  // are the changes; every surface, border and muted text value kept its previous value.
  expect(createHash("sha256").update(JSON.stringify(slots)).digest("hex")).toBe(
    "bf52b387de1403ef565b3b5b441566f80d9d796679f7557a05199cd45063fa71",
  );
  for (const config of CONFIGS) {
    for (const [name, role] of Object.entries(deriveConfigColors(config))) {
      const [strongLightness = 0, , strongHue = 0] = readOklch(role.css.dark);
      const slots = role.roleSlots.dark;
      for (const [text, surface, floor] of [
        [slots.fg, slots["surface-strong"], 4.6],
        [slots.icon, slots.surface, 3.1],
        [slots["icon-strong"], slots["surface-strong"], 3.1],
      ] as const) {
        const [lightness = 0, , hue = 0] = readOklch(text);
        // The separation turns error toward red and warning toward yellow, at most 8°, and may
        // darken them; elsewhere a contrast floor may only lighten the colour.
        const isSeparated = name === "error" || name === "warning";
        const turn = Number((name === "error" ? strongHue - hue : hue - strongHue).toFixed(6));
        expect(turn).toBeGreaterThanOrEqual(0);
        expect(turn).toBeLessThanOrEqual(isSeparated ? 8 : 0);
        expect(lightness).toBeGreaterThanOrEqual(isSeparated ? 0 : strongLightness);
        expect(contrast(readColor(text), readColor(surface))).toBeGreaterThanOrEqual(floor);
      }
    }
  }
  const roles = deriveConfigColors(DEFAULT_TENON_CONFIG);
  const names = ["info", "success", "warning", "error"] as const;
  expect(names).toHaveLength(4);
  for (const name of names) {
    expect(roles[name].roleSlots.dark.icon).toBe(roles[name].css.dark);
  }
  for (const slot of ["fg", "icon", "icon-strong"] as const) {
    for (const mode of MODES) {
      expect(
        getOklabDistance(roles.error.roleSlots[mode][slot], roles.warning.roleSlots[mode][slot]),
      ).toBeGreaterThanOrEqual(0.1);
    }
  }
});

it("caps standard surfaces, turns warm hues toward yellow and keeps a brighter success (D-803)", () => {
  const roles = deriveConfigColors(DEFAULT_TENON_CONFIG);
  for (const name of ["info", "warning", "error"] as const) {
    const [lightness, chroma = 1] = readOklch(roles[name].roleSlots.light.surface);
    expect(lightness).toBe(0.968);
    expect(chroma).toBeLessThanOrEqual(0.016);
  }
  const [successLightness, successChroma] = readOklch(roles.success.roleSlots.light.surface);
  expect([successLightness, successChroma]).toStrictEqual([0.972, 0.034]);

  // The documented warm-hue rule: continuous, zero at red (27°) and at yellow (85°).
  const surfaceHue = (hue: number) =>
    hue + Math.min(1, Math.max(0, (hue - 27) / 31)) * Math.max(0, 85 - hue) * 0.45;
  const seeds = ["#dc2626", "#ea580c", "#d97706", "#f59e0b", "#eab308", "#108846"];
  expect(seeds).toHaveLength(6);
  for (const seed of seeds) {
    const { warning } = deriveConfigColors(
      resolveTenonConfig({}, { tokens: { colors: { warning: seed } } }),
    );
    const [, , seedHue = 0] = readOklch(warning.css.light);
    const { surface, border } = warning.roleSlots.light;
    expect(readOklch(surface)[2]).toBeCloseTo(surfaceHue(seedHue), 4);
    expect(readOklch(border)[2]).toBeCloseTo(surfaceHue(seedHue), 4);
  }
  // The default warning (amber-600, 58°) reads cream; red keeps its hue.
  expect(readOklch(roles.warning.roleSlots.light.surface)[2]).toBeCloseTo(70.33, 1);
  const [, , errorHue = 0] = readOklch(roles.error.css.light);
  expect(readOklch(roles.error.roleSlots.light.surface)[2]).toBeCloseTo(errorHue, 0);

  const error = roles.error.roleSlots.dark;
  const warning = roles.warning.roleSlots.dark;
  expect(getOklabDistance(error.surface, warning.surface)).toBeGreaterThanOrEqual(0.015);
  expect(getOklabDistance(error.border, warning.border)).toBeGreaterThanOrEqual(0.04);

  // A near-black seed still lifts its dark surface and border above the card.
  const [cardLightness] = DEFAULT_TENON_CONFIG.tokens.materials.dark.card;
  const nearBlack = deriveConfigColors(
    resolveTenonConfig({}, { tokens: { colors: { warning: "#171717" } } }),
  ).warning.roleSlots.dark;
  const [surfaceLightness = 0] = readOklch(nearBlack.surface);
  expect(surfaceLightness).toBeGreaterThan(cardLightness);
  expect(readOklch(nearBlack.border)[0]).toBeGreaterThan(surfaceLightness);
});

function getOklabDistance(left: string, right: string) {
  const toOklab = (css: string) => {
    const [lightness = 0, chroma = 0, hue = 0] = readOklch(css);
    const angle = (hue * Math.PI) / 180;
    return [lightness, chroma * Math.cos(angle), chroma * Math.sin(angle)];
  };
  const target = toOklab(right);
  return Math.hypot(...toOklab(left).map((value, index) => value - (target[index] ?? 0)));
}

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const MODES = ["light", "dark"] as const;

// The project's canonical colour literal is oklch() with three unitless, signed channels. Another
// function, unit, alpha or channel count fails here instead of comparing loose numbers.
const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?`;
const OKLCH = new RegExp(String.raw`^oklch\(\s*(${NUMBER})\s+(${NUMBER})\s+(${NUMBER})\s*\)$`, "i");
function readOklch(css: string) {
  const channels = OKLCH.exec(css.trim())?.slice(1, 4).map(Number);
  if (!channels) {
    throw new Error(`Expected a unitless oklch() colour: ${css}`);
  }
  return channels;
}

// The root and every local region read these generated per-mode values.
it("keeps non-error descriptions on the muted text token and Error B's stronger neutral", () => {
  const roles = deriveConfigColors(DEFAULT_TENON_CONFIG);
  for (const mode of MODES) {
    const descriptions = (name: "info" | "success" | "warning" | "error") => [
      roles[name].roleSlots[mode]["fg-muted"],
      roles[name].roleSlots[mode]["fg-muted-strong"],
    ];
    const muted = readOklch(SHADCN_MODE_VALUES["--muted-foreground"][mode]);
    for (const description of [
      ...descriptions("info"),
      ...descriptions("success"),
      ...descriptions("warning"),
    ]) {
      expect(readOklch(description)).toStrictEqual(muted);
    }
    // Error B stays neutral but stronger: darker in light mode, lighter in dark mode.
    for (const description of descriptions("error")) {
      const [lightness = 0, ...hue] = readOklch(description);
      const [mutedLightness = 0] = muted;
      expect(hue).toStrictEqual([0, 0]);
      expect(mode === "light" ? lightness < mutedLightness : lightness > mutedLightness).toBe(true);
    }
  }
});

it("keeps the serialized solver's private foreground mirror on the foreground token", () => {
  // deriveColorCore is serialized into the first-paint script, so it cannot read CSS or import a
  // shared constant; this source coupling keeps its readable-surface reference on the real token.
  const mirror =
    /function getForeground\(isDark: boolean\): Color \{\s+return \[isDark \? ([\d.]+) : ([\d.]+), 0, 0\];/.exec(
      read("./color-core.util.ts"),
    );
  expect(mirror).not.toBeNull();
  const solved = { dark: Number(mirror?.[1]), light: Number(mirror?.[2]) };
  for (const mode of MODES) {
    expect(readOklch(SHADCN_MODE_VALUES["--foreground"][mode])).toStrictEqual([solved[mode], 0, 0]);
  }
});

// Every slot stays in gamut, and its text, icons and solid states pass WCAG on CSS and raster colours,
// in grayscale when the filter is on.
function checkSlots(
  roleSlots: ReturnType<typeof deriveColorCore>["roleSlots"],
  isGrayscale: boolean,
) {
  for (const mode of ["light", "dark"] as const) {
    const slots = roleSlots[mode];
    for (const css of Object.values(slots)) {
      for (const channel of readColor(css)) {
        expect(channel).toBeGreaterThanOrEqual(-0.000001);
        expect(channel).toBeLessThanOrEqual(1.000001);
      }
    }
    for (const raster of [false, true]) {
      const measure = (css: string) => {
        const rgb = readColor(css);
        const channels = raster ? rgb.map((value) => Math.round(value * 255) / 255) : rgb;
        const gray = channels.reduce(
          (total, value, index) => total + value * ([0.2126, 0.7152, 0.0722][index] ?? 0),
          0,
        );
        return isGrayscale ? [gray, gray, gray] : channels;
      };
      for (const [surface, muted, icon] of [
        ["surface", "fg-muted", "icon"],
        ["surface-strong", "fg-muted-strong", "icon-strong"],
      ] as const) {
        const background = measure(slots[surface]);
        expect(contrast(measure(slots.fg), background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(measure(slots[muted]), background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(measure(slots[icon]), background)).toBeGreaterThanOrEqual(3);
      }
      for (const solid of ["solid", "solid-hover", "solid-active"] as const) {
        expect(contrast(measure(slots["on-solid"]), measure(slots[solid]))).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  }
}

// Independent WCAG measurement evaluates the serialized public CSS, including byte rasterization.
function readColor(css: string) {
  const values = css.match(/[\d.]+/g)?.map(Number);
  const [lightness, chroma, hue] = values ?? [];
  if (lightness === undefined || chroma === undefined || hue === undefined) {
    throw new Error(`Invalid test colour: ${css}`);
  }
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((value) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055));
}

function contrast(left: number[], right: number[]) {
  const luminance = (channels: number[]) =>
    channels.reduce(
      (total, value, index) =>
        total +
        (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4) *
          ([0.2126, 0.7152, 0.0722][index] ?? 0),
      0,
    );
  return (
    (Math.max(luminance(left), luminance(right)) + 0.05) /
    (Math.min(luminance(left), luminance(right)) + 0.05)
  );
}
