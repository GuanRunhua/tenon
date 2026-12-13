import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";

import { BRAND_PRESETS } from "#/lib/constants/appearance.constants.ts";
import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-preset.constants.ts";
import { deriveConfigColors, resolveTenonConfig } from "#/lib/utils/tenon-config.util.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { deriveColorCore } from "./color-core.util.ts";

// Independent matrix evaluation tests the serialized CSS, not internal solver state.
function readColor(css: string) {
  const values = css.match(/[\d.]+/g)?.map(Number);
  const [lightness, chroma, hue] = values ?? [];
  if (lightness === undefined || chroma === undefined || hue === undefined) {
    throw new Error(`Invalid test colour: ${css}`);
  }
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const lms = [
    lightness + 0.3963377774 * a + 0.2158037573 * b,
    lightness - 0.1055613458 * a - 0.0638541728 * b,
    lightness - 0.0894841775 * a - 1.291485548 * b,
  ].map((value) => value ** 3);
  const rgb = [
    [4.0767416621, -3.3077115913, 0.2309699292],
    [-1.2684380046, 2.6097574011, -0.3413193965],
    [-0.0041960863, -0.7034186147, 1.707614701],
  ].map((row) => row.reduce((total, value, index) => total + value * (lms[index] ?? 0), 0));
  return rgb.map((value) =>
    value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055,
  );
}

// WCAG luminance follows sRGB compositing, including the alpha brand surface.
function measureContrast(left: number[], right: number[]) {
  const luminance = (rgb: number[]) =>
    rgb.reduce(
      (total, value, index) =>
        total +
        (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4) *
          ([0.2126, 0.7152, 0.0722][index] ?? 0),
      0,
    );
  const [low, high] = [luminance(left), luminance(right)].sort((a, b) => a - b);
  if (low === undefined || high === undefined) {
    throw new Error("Missing luminance");
  }
  return (high + 0.05) / (low + 0.05);
}

const SURFACES = {
  light: {
    background: "oklch(1 0 0)",
    card: "oklch(1 0 0)",
    popover: "oklch(1 0 0)",
    panel: "oklch(1 0 0)",
    canvas: "oklch(0.972 0.004 262)",
    muted: "oklch(0.97 0 0)",
    accent: "oklch(0.97 0 0)",
    secondary: "oklch(0.97 0 0)",
  },
  dark: {
    background: "oklch(0.145 0 0)",
    card: "oklch(0.205 0 0)",
    popover: "oklch(0.205 0 0)",
    panel: "oklch(0.185 0.003 262)",
    canvas: "oklch(0.115 0.004 262)",
    muted: "oklch(0.269 0 0)",
    accent: "oklch(0.269 0 0)",
    secondary: "oklch(0.269 0 0)",
  },
} as const;

it("keeps every serialized brand pair in gamut and passes all four contrast groups", () => {
  expect(BRAND_PRESETS).toHaveLength(6);
  let seed = 701;
  const randomColors = Array.from({ length: 128 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return `#${(seed & 0xffffff).toString(16).padStart(6, "0")}`;
  });
  for (const hex of [
    ...BRAND_PRESETS.map((preset) => preset.hex),
    "#000000",
    "#ffffff",
    "#ffff00",
    "#00ffff",
    "#808080",
    ...randomColors,
  ]) {
    const colors = deriveColorCore(hex);
    for (const mode of ["light", "dark"] as const) {
      const brand = readColor(colors.css[mode]);
      const foreground = readColor(
        colors.css[mode === "light" ? "lightForeground" : "darkForeground"],
      );
      for (const channel of [...brand, ...foreground]) {
        expect(channel, `${hex} ${mode} gamut`).toBeGreaterThanOrEqual(-0.000001);
        expect(channel, `${hex} ${mode} gamut`).toBeLessThanOrEqual(1.000001);
      }
      expect(
        measureContrast(brand, foreground),
        `${hex} ${mode} foreground`,
      ).toBeGreaterThanOrEqual(4.5);
      for (const [name, css] of Object.entries(SURFACES[mode])) {
        expect(
          measureContrast(brand, readColor(css)),
          `${hex} ${mode} ${name}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      const alpha = mode === "light" ? 0.1 : 0.18;
      const panel = readColor(SURFACES[mode].panel);
      const soft = brand.map((value, index) => value * alpha + (panel[index] ?? 0) * (1 - alpha));
      expect(measureContrast(brand, soft), `${hex} ${mode} soft`).toBeGreaterThanOrEqual(4.5);
      expect(colors.actual[mode]).toMatch(/^#[0-9a-f]{6}$/);
      expect(colors.isAdjusted[mode]).toBe(colors.actual[mode] !== hex);
    }
  }
});

it("keeps the solver surfaces and default fallback in step with the actual stylesheet", () => {
  const sheet = readFileSync(new URL("../styles/theme-defaults.gen.css", import.meta.url), "utf8");
  for (const mode of ["light", "dark"] as const) {
    for (const [name, css] of Object.entries(SURFACES[mode])) {
      expect(sheet).toContain(`--tn-${name}-${mode}: ${css};`);
    }
  }
  const colors = deriveColorCore("#245fd4");
  const expected = {
    "tn-brand-solid-light": colors.css.light,
    "tn-brand-on-solid-light": colors.css.lightForeground,
    "tn-brand-solid-dark": colors.css.dark,
    "tn-brand-on-solid-dark": colors.css.darkForeground,
  };
  for (const [name, value] of Object.entries(expected)) {
    const actual = new RegExp(`--${name}:\\s*([^;]+);`).exec(sheet)?.[1];
    if (!actual) {
      throw new Error(`Missing CSS token ${name}`);
    }
    // The formatter removes trailing zeroes; compare the rendered numeric colour instead of typography.
    expect(readColor(actual)).toStrictEqual(readColor(value));
  }
});

// The browser rasterizes the final CSS mix; separately check the public hex representation.
function quantizeColor(rgb: number[]) {
  return rgb.map((channel) => Math.round(Math.min(1, Math.max(0, channel)) * 255) / 255);
}

// Deriving 3012 colours takes about 2s on a fast machine and over 10s on a loaded 4-core CI runner.
it("keeps all four contrast groups above 4.5 after final 8-bit rasterization", () => {
  let seed = 701;
  const randomColors = Array.from({ length: 3000 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return `#${(seed & 0xffffff).toString(16).padStart(6, "0")}`;
  });
  expect(randomColors).toHaveLength(3000);
  const colors = [
    "#c29162",
    "#000000",
    "#ffffff",
    "#ffff00",
    "#00ffff",
    "#808080",
    ...BRAND_PRESETS.map((preset) => preset.hex),
    ...randomColors,
  ];
  expect(colors).toHaveLength(3012);
  for (const hex of colors) {
    const derived = deriveColorCore(hex);
    for (const mode of ["light", "dark"] as const) {
      const brand = readColor(derived.css[mode]);
      const rasterBrand = quantizeColor(brand);
      const foreground = quantizeColor(
        readColor(derived.css[mode === "light" ? "lightForeground" : "darkForeground"]),
      );
      const panel = readColor(SURFACES[mode].panel);
      const rasterPanel = quantizeColor(panel);
      const alpha = mode === "light" ? 0.1 : 0.18;
      const cssTint = quantizeColor(
        brand.map((value, index) => value * alpha + (panel[index] ?? 0) * (1 - alpha)),
      );
      const hexTint = quantizeColor(
        rasterBrand.map((value, index) => value * alpha + (rasterPanel[index] ?? 0) * (1 - alpha)),
      );
      const backgrounds = {
        foreground,
        ...Object.fromEntries(
          Object.entries(SURFACES[mode]).map(([name, css]) => [
            name,
            quantizeColor(readColor(css)),
          ]),
        ),
        cssTint,
        hexTint,
      };
      for (const [name, background] of Object.entries(backgrounds)) {
        expect(
          measureContrast(rasterBrand, background),
          `${hex} ${mode} ${name}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      for (const state of ["solid-hover", "solid-active"] as const) {
        expect(
          measureContrast(quantizeColor(readColor(derived.roleSlots[mode][state])), foreground),
          `${hex} ${mode} primary ${state}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      const actualHex = `#${rasterBrand
        .map((value) =>
          Math.round(value * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")}`;
      expect(derived.actual[mode]).toBe(actualHex);
    }
  }
}, 30_000);

it("keeps semantic recipes readable on every selected material with recommendation off and grayscale", () => {
  const presets = Object.keys(TENON_THEME_PRESETS);
  expect(presets).toHaveLength(4);
  for (const themePreset of presets) {
    for (const isGrayscaleEnabled of [false, true]) {
      for (const raw of ["#ffffff", "#ffff00", "#00ffff", "#ff00ff", "#000000"]) {
        const preferences = preferencesSchema.parse({
          themePreset,
          tokens: {
            colors: { primary: raw, info: raw, success: raw, warning: raw, error: raw },
            colorPolicy: {
              isColorRecommendationEnabled: false,
              isInfoFollowingPrimary: false,
              isGrayscaleEnabled: isGrayscaleEnabled,
            },
          },
        });
        const config = resolveTenonConfig(TENON_THEME_PRESETS[preferences.themePreset], {
          tokens: {
            colors: preferences.tokens.colors,
            colorPolicy: preferences.tokens.colorPolicy,
          },
        });
        const recipe = config.tokens.materials;
        const colors = deriveConfigColors(config);
        const render = (rgb: number[]) => {
          const raster = quantizeColor(rgb);
          if (!isGrayscaleEnabled) {
            return raster;
          }
          const gray = raster.reduce(
            (sum, channel, index) => sum + channel * ([0.2126, 0.7152, 0.0722][index] ?? 0),
            0,
          );
          const byte = Math.round(gray * 255) / 255;
          return [byte, byte, byte];
        };
        for (const [name, role] of Object.entries(colors)) {
          expect(role.original).toBe(raw);
          for (const mode of ["light", "dark"] as const) {
            const ink = readColor(role.css[mode]);
            const foreground = readColor(
              role.css[mode === "light" ? "lightForeground" : "darkForeground"],
            );
            expect(
              measureContrast(render(ink), render(foreground)),
              `${themePreset} ${mode} ${name} foreground`,
            ).toBeGreaterThanOrEqual(4.5);
            for (const [surfaceName, coordinates] of Object.entries(recipe[mode])) {
              const surface = readColor(`oklch(${coordinates.join(" ")})`);
              expect(
                measureContrast(render(ink), render(surface)),
                `${themePreset} ${mode} ${name} ${surfaceName}`,
              ).toBeGreaterThanOrEqual(4.5);
              let alpha = 0.1;
              if (mode === "dark") {
                alpha = name === "primary" ? 0.18 : 0.2;
              }
              const tint = ink.map(
                (channel, index) => channel * alpha + (surface[index] ?? 0) * (1 - alpha),
              );
              expect(
                measureContrast(render(ink), render(tint)),
                `${themePreset} ${mode} ${name} tinted ${surfaceName}`,
              ).toBeGreaterThanOrEqual(4.5);
            }
          }
        }
      }
    }
  }
});

it("preserves valid achromatic emphasis and gives Info its own seed beside it", () => {
  const baseline = preferencesSchema.parse({
    themePreset: "baseline",
    tokens: { colors: { primary: "#171717", info: "#0284c7" } },
  });
  const linked = deriveConfigColors(
    resolveTenonConfig(TENON_THEME_PRESETS[baseline.themePreset], {
      tokens: { colors: baseline.tokens.colors, colorPolicy: baseline.tokens.colorPolicy },
    }),
  );
  expect(linked.primary.actual.light).toBe("#171717");
  expect(linked.primary.recommended).toBe("#171717");
  // An achromatic primary cannot lead Info, so Info takes its own seed even when linked (Q40).
  expect(linked.info.original).toBe("#0284c7");
  const separate = deriveConfigColors(
    resolveTenonConfig(TENON_THEME_PRESETS[baseline.themePreset], {
      tokens: {
        colors: baseline.tokens.colors,
        colorPolicy: { ...baseline.tokens.colorPolicy, isInfoFollowingPrimary: false },
      },
    }),
  );
  expect(separate.info.original).toBe("#0284c7");
  expect(separate.info.actual).toStrictEqual(linked.info.actual);
  expect(baseline.tokens.colors.info).toBe("#0284c7");
});
