import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";

import { TENON_THEME_PRESETS } from "#/lib/constants/theme-profile.constants.ts";

import { deriveColorCore } from "./color-core.util.ts";
import { getTenonConfigCss } from "./tenon-config-dom.util.ts";
import {
  DEFAULT_TENON_CONFIG,
  deriveConfigColors,
  resolveTenonConfig,
} from "./tenon-config.util.ts";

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
  const legacy = CONFIGS.map((config) =>
    Object.fromEntries(
      Object.entries(deriveConfigColors(config)).map(
        ([name, { statusTiers: _statusTiers, ...role }]) => [name, role],
      ),
    ),
  );
  // Recorded from the unchanged solver at base973ac99 before adding status tiers.
  expect(createHash("sha256").update(JSON.stringify(legacy)).digest("hex")).toBe(
    "3e1263f2f317022b9a0faa9478de8d5108f451479e77bde3d9ab7490d90a664b",
  );
});

it("adds in-gamut readable tiers under the actual grayscale filter and source-chroma policies", () => {
  for (const config of CONFIGS) {
    for (const role of Object.values(deriveConfigColors(config))) {
      checkTiers(role.statusTiers, config.tokens.colorPolicy.isGrayscaleEnabled);
    }
  }
  const seeds = ["#000000", "#ffffff", "#808080", "#ffff00", "#00ffff", "#ff00ff", "#ea580c"];
  expect(seeds).toHaveLength(7);
  for (const seed of seeds) {
    for (const isRecommendationEnabled of [false, true]) {
      for (const isGrayscaleEnabled of [false, true]) {
        checkTiers(
          deriveColorCore(seed, {
            isRecommendationEnabled,
            isGrayscaleEnabled,
            statusRole: "error",
          }).statusTiers,
          isGrayscaleEnabled,
        );
      }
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
  expect(custom.warning.statusTiers).not.toStrictEqual(roles.warning.statusTiers);
  expect(custom.error).toStrictEqual(roles.error);
  for (const mode of ["light", "dark"] as const) {
    const error = roles.error.statusTiers[mode];
    expect(error.standard.description).toBe(error.emphasized.description);
    expect(readColor(error.emphasized.description)[0]).toBeGreaterThan(0);
    expect(error.emphasized.description).toBe(
      `oklch(${mode === "light" ? "0.40000000" : "0.80000000"} 0.00000000 0.000000)`,
    );
    expect(error.emphasized.surface).not.toBe(error.standard.surface);
    const warningHue = Number(roles.warning.css[mode].split(" ")[2]?.replace(")", ""));
    for (const tier of Object.values(roles.warning.statusTiers[mode])) {
      expect(Number(tier.text.split(" ")[2]?.replace(")", ""))).toBe(warningHue);
    }
  }
  expect(() => deriveColorCore("#ABCDEF")).toThrow("Invalid canonical colour");
});

it("starts dark titles and icons from the role's strong dark colour and leaves every other tier value", () => {
  const kept = CONFIGS.map((config) =>
    Object.fromEntries(
      Object.entries(deriveConfigColors(config)).map(([name, { statusTiers }]) => [
        name,
        {
          light: statusTiers.light,
          dark: Object.fromEntries(
            Object.entries(statusTiers.dark).map(
              ([strength, { text: _text, icon: _icon, ...tier }]) => [strength, tier],
            ),
          ),
        },
      ]),
    ),
  );
  // Re-recorded when D-803 changed the standard surfaces and borders; D-797 itself changed only
  // the dark titles and icons excluded here.
  expect(createHash("sha256").update(JSON.stringify(kept)).digest("hex")).toBe(
    "d8d1dc2946a69a267956589e85d042582d1706032379c38f401f53960f945917",
  );
  for (const config of CONFIGS) {
    for (const role of Object.values(deriveConfigColors(config))) {
      const [strongLightness = 0, , strongHue] = readOklch(role.css.dark);
      for (const tier of Object.values(role.statusTiers.dark)) {
        for (const color of [tier.text, tier.icon]) {
          const [lightness = 0, , hue] = readOklch(color);
          // A contrast floor may only lighten it.
          expect(hue).toBe(strongHue);
          expect(lightness).toBeGreaterThanOrEqual(strongLightness);
        }
        // The solver's own floors on both strengths, above checkTiers' WCAG 4.5:1 and 3:1.
        const surface = readColor(tier.surface);
        expect(contrast(readColor(tier.text), surface)).toBeGreaterThanOrEqual(4.6);
        expect(contrast(readColor(tier.icon), surface)).toBeGreaterThanOrEqual(3.1);
      }
    }
  }
  const roles = deriveConfigColors(DEFAULT_TENON_CONFIG);
  const names = ["info", "success", "warning", "error"] as const;
  expect(names).toHaveLength(4);
  for (const name of names) {
    const { standard } = roles[name].statusTiers.dark;
    expect(standard.text).toBe(roles[name].css.dark);
    expect(standard.icon).toBe(roles[name].css.dark);
  }
  for (const strength of ["standard", "emphasized"] as const) {
    const error = roles.error.statusTiers.dark[strength];
    const warning = roles.warning.statusTiers.dark[strength];
    expect(getOklabDistance(error.text, warning.text)).toBeGreaterThanOrEqual(0.1);
    expect(getOklabDistance(error.icon, warning.icon)).toBeGreaterThanOrEqual(0.1);
  }
});

it("caps standard surfaces, turns warm hues toward yellow and keeps a brighter success (D-803)", () => {
  const roles = deriveConfigColors(DEFAULT_TENON_CONFIG);
  for (const name of ["info", "warning", "error"] as const) {
    const [lightness, chroma = 1] = readOklch(roles[name].statusTiers.light.standard.surface);
    expect(lightness).toBe(0.968);
    expect(chroma).toBeLessThanOrEqual(0.016);
  }
  const [successLightness, successChroma] = readOklch(
    roles.success.statusTiers.light.standard.surface,
  );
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
    const { surface, border } = warning.statusTiers.light.standard;
    expect(readOklch(surface)[2]).toBeCloseTo(surfaceHue(seedHue), 4);
    expect(readOklch(border)[2]).toBeCloseTo(surfaceHue(seedHue), 4);
  }
  // The default warning (amber-600, 58°) reads cream; red keeps its hue.
  expect(readOklch(roles.warning.statusTiers.light.standard.surface)[2]).toBeCloseTo(70.33, 1);
  const [, , errorHue = 0] = readOklch(roles.error.css.light);
  expect(readOklch(roles.error.statusTiers.light.standard.surface)[2]).toBeCloseTo(errorHue, 0);

  const error = roles.error.statusTiers.dark.standard;
  const warning = roles.warning.statusTiers.dark.standard;
  expect(getOklabDistance(error.surface, warning.surface)).toBeGreaterThanOrEqual(0.015);
  expect(getOklabDistance(error.border, warning.border)).toBeGreaterThanOrEqual(0.04);

  // A near-black seed still lifts its dark surface and border above the card.
  const [cardLightness = 1] = readToken(FOUNDATION, ".dark {", "card").map(readOklch)[0] ?? [];
  const nearBlack = deriveConfigColors(
    resolveTenonConfig({}, { tokens: { colors: { warning: "#171717" } } }),
  ).warning.statusTiers.dark.standard;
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
const FOUNDATION = read("../../styles/foundation.css");
const APPEARANCE = read("../../styles/appearance.css");
const MODES = ["light", "dark"] as const;
// The tiers are solved against the text tokens of the root theme and of local appearance regions.
const TEXT_BLOCKS = {
  light: [
    [FOUNDATION, ":root {"],
    [APPEARANCE, '[data-appearance-region="light"] {'],
  ],
  dark: [
    [FOUNDATION, ".dark {"],
    [APPEARANCE, '[data-appearance-region="dark"] {'],
  ],
} as const;

// Every declaration of the token in every block of the selector, so a later override in the same
// or another block cannot hide drift.
function readToken(sheet: string, selector: string, name: string) {
  const declaration = new RegExp(String.raw`(?<![\w-])--${name}:\s*([^;]+);`, "g");
  const values = sheet
    .split(selector)
    .slice(1)
    .flatMap((block) =>
      [...(block.split("}")[0] ?? "").matchAll(declaration)].map(([, value = ""]) => value),
    );
  if (values.length === 0) {
    throw new Error(`Missing --${name} in ${selector}`);
  }
  return values;
}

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

it("keeps non-error descriptions on the stylesheet muted text and Error B's stronger neutral", () => {
  const roles = deriveConfigColors(DEFAULT_TENON_CONFIG);
  for (const mode of MODES) {
    const tiers = (name: "info" | "success" | "warning" | "error") =>
      Object.values(roles[name].statusTiers[mode]);
    for (const [sheet, selector] of TEXT_BLOCKS[mode]) {
      for (const muted of readToken(sheet, selector, "muted-foreground").map(readOklch)) {
        for (const tier of [...tiers("info"), ...tiers("success"), ...tiers("warning")]) {
          expect(readOklch(tier.description)).toStrictEqual(muted);
        }
        // Error B stays neutral but stronger: darker in light mode, lighter in dark mode.
        for (const tier of tiers("error")) {
          const [lightness = 0, ...hue] = readOklch(tier.description);
          const [mutedLightness = 0] = muted;
          expect(hue).toStrictEqual([0, 0]);
          expect(mode === "light" ? lightness < mutedLightness : lightness > mutedLightness).toBe(
            true,
          );
        }
      }
    }
  }
});

it("keeps the serialized solver's private foreground mirror on the stylesheet foreground", () => {
  // deriveColorCore is serialized into the first-paint script, so it cannot read CSS or import a
  // shared constant; this source coupling keeps its readable-surface reference on the real token.
  const mirror = /const foreground: Color = \[isDark \? ([\d.]+) : ([\d.]+), 0, 0\];/.exec(
    read("./color-core.util.ts"),
  );
  expect(mirror).not.toBeNull();
  const solved = { dark: Number(mirror?.[1]), light: Number(mirror?.[2]) };
  for (const mode of MODES) {
    for (const [sheet, selector] of TEXT_BLOCKS[mode]) {
      for (const foreground of readToken(sheet, selector, "foreground").map(readOklch)) {
        expect(foreground).toStrictEqual([solved[mode], 0, 0]);
      }
    }
  }
});

it("keeps all 80 stylesheet fallback tiers numerically equal to the default configured mapper", () => {
  const published = Object.entries(
    getTenonConfigCss(DEFAULT_TENON_CONFIG, deriveConfigColors(DEFAULT_TENON_CONFIG)),
  ).filter(([name]) => name.startsWith("--status-"));
  const fallbacks = [...FOUNDATION.matchAll(/(?<![\w-])(--status-[\w-]+):\s*([^;]+);/g)].map(
    ([, name = "", value = ""]) => [name, value] as const,
  );
  expect(published).toHaveLength(80);
  expect(new Set(fallbacks.map(([name]) => name)).size).toBe(fallbacks.length);
  expect(fallbacks.map(([name]) => name).toSorted()).toStrictEqual(
    published.map(([name]) => name).toSorted(),
  );
  expect(
    Object.fromEntries(fallbacks.map(([name, value]) => [name, readOklch(value)])),
  ).toStrictEqual(Object.fromEntries(published.map(([name, value]) => [name, readOklch(value)])));
});

function checkTiers(
  tiers: ReturnType<typeof deriveColorCore>["statusTiers"],
  isGrayscale: boolean,
) {
  for (const mode of ["light", "dark"] as const) {
    for (const tier of Object.values(tiers[mode])) {
      const colors = Object.fromEntries(
        Object.entries({ ...tier, selectedTitle: tiers[mode].emphasized.text }).map(
          ([name, value]) => [name, readColor(value)],
        ),
      );
      for (const channels of Object.values(colors)) {
        for (const channel of channels) {
          expect(channel).toBeGreaterThanOrEqual(-0.000001);
          expect(channel).toBeLessThanOrEqual(1.000001);
        }
      }
      for (const raster of [false, true]) {
        const measured = Object.fromEntries(
          Object.entries(colors).map(([name, rgb]) => {
            const channels = raster ? rgb.map((value) => Math.round(value * 255) / 255) : rgb;
            const gray = channels.reduce(
              (total, value, index) => total + value * ([0.2126, 0.7152, 0.0722][index] ?? 0),
              0,
            );
            return [name, isGrayscale ? [gray, gray, gray] : channels];
          }),
        );
        expect(contrast(measured.text ?? [], measured.surface ?? [])).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(measured.selectedTitle ?? [], measured.surface ?? []),
        ).toBeGreaterThanOrEqual(4.5);
        expect(contrast(measured.description ?? [], measured.surface ?? [])).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(contrast(measured.icon ?? [], measured.surface ?? [])).toBeGreaterThanOrEqual(3);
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
