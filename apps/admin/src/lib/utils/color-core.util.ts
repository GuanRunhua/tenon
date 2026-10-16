type Color = readonly [number, number, number];
export type ColorSurfaces = {
  light: readonly Color[];
  dark: readonly Color[];
  lightPanel: Color;
  darkPanel: Color;
};
type ColorOptions = {
  surfaces?: ColorSurfaces;
  isGrayscaleEnabled?: boolean;
  isNeutralInverted?: boolean;
  isRecommendationEnabled?: boolean;
  tintAlpha?: { light: number; dark: number };
};

// Self-contained colour math is serialized into the first-paint script and reused by runtime.
export function deriveColorCore(hex: string, options: ColorOptions = {}) {
  if (!/^#[0-9a-f]{6}$/.test(hex)) {
    throw new Error("Invalid canonical colour");
  }
  type Color = readonly [number, number, number];

  // Decode an sRGB channel before computing luminance or applying the OKLab matrices.
  function toLinear(value: number) {
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }

  // Encode a linear sRGB channel for CSS compositing and hex display.
  function toGamma(value: number) {
    return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
  }

  // Convert the validated preference to perceptual coordinates before adjusting contrast.
  function hexToOklch(hex: string): Color {
    const r = toLinear(Number.parseInt(hex.slice(1, 3), 16) / 255);
    const g = toLinear(Number.parseInt(hex.slice(3, 5), 16) / 255);
    const b = toLinear(Number.parseInt(hex.slice(5, 7), 16) / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const blue = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const chroma = Math.hypot(a, blue);
    return [
      lightness,
      chroma < 1e-7 ? 0 : chroma,
      chroma < 1e-7 ? 0 : ((Math.atan2(blue, a) * 180) / Math.PI + 360) % 360,
    ];
  }

  // Inverse OKLab transform; keeping unclipped channels makes gamut loss observable.
  function toLinearRgb([lightness, chroma, hue]: Color): Color {
    const a = chroma * Math.cos((hue * Math.PI) / 180);
    const b = chroma * Math.sin((hue * Math.PI) / 180);
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }

  // Only floating-point matrix noise is tolerated; actual out-of-range colours lose chroma.
  function isInGamut(color: Color) {
    return toLinearRgb(color).every((channel) => channel >= -1e-10 && channel <= 1 + 1e-10);
  }

  // Quantize before checking so the browser receives the exact tested candidate; reduce chroma only.
  function fitGamut(lightness: number, chroma: number, hue: number): Color {
    const light = Number(lightness.toFixed(8));
    const angle = Number(hue.toFixed(6));
    const candidate: Color = [light, Math.floor(chroma * 1e8) / 1e8, angle];
    if (isInGamut(candidate)) {
      return candidate;
    }
    let low = 0;
    let high = chroma;
    for (let index = 0; index < 28; index++) {
      const middle = (low + high) / 2;
      if (isInGamut([light, middle, angle])) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return [light, Math.floor(low * 1e8) / 1e8, angle];
  }

  // WCAG 2 relative luminance uses linear sRGB channels.
  function getLuminance([r, g, b]: Color) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // Contrast is direction independent: the darker colour always supplies the denominator.
  function getContrast(left: Color, right: Color) {
    const a = getLuminance(left);
    const b = getLuminance(right);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  // These surfaces mirror styles/foundation.css; a regression test reads that stylesheet to
  // detect drift.
  const LIGHT_SURFACES: readonly Color[] = [
    [1, 0, 0],
    [0.972, 0.004, 262],
    [0.97, 0, 0],
  ];
  const DARK_SURFACES: readonly Color[] = [
    [0.145, 0, 0],
    [0.205, 0, 0],
    [0.185, 0.003, 262],
    [0.115, 0.004, 262],
    [0.269, 0, 0],
  ];

  // Alpha blending happens in gamma-encoded sRGB before WCAG linearization.
  function mixSurface(brand: Color, panel: Color, alpha: number): Color {
    const mix = (index: 0 | 1 | 2) =>
      toLinear(toGamma(brand[index]) * alpha + toGamma(panel[index]) * (1 - alpha));
    return [mix(0), mix(1), mix(2)];
  }

  // Raster checks quantize gamma-encoded channels, then return to linear light for WCAG luminance.
  function quantizeLinearRgb(color: Color, rounding: "round" | "floor" | "ceil" = "round"): Color {
    const channel = (index: 0 | 1 | 2) =>
      toLinear(Math[rounding](Math.min(1, Math.max(0, toGamma(color[index]))) * 255) / 255);
    return [channel(0), channel(1), channel(2)];
  }

  // Primary fills and brand text pass both serialized CSS and its final 8-bit rasterization.
  function passesContrast(brand: Color, foreground: Color, isDark: boolean) {
    const rgb = toLinearRgb(brand);
    const rasterBrand = quantizeLinearRgb(rgb);
    const surfaces = (
      isDark
        ? (options.surfaces?.dark ?? DARK_SURFACES)
        : (options.surfaces?.light ?? LIGHT_SURFACES)
    ).map(toLinearRgb);
    const panel = toLinearRgb(
      isDark
        ? (options.surfaces?.darkPanel ?? [0.185, 0.003, 262])
        : (options.surfaces?.lightPanel ?? [1, 0, 0]),
    );
    const alpha = isDark ? (options.tintAlpha?.dark ?? 0.18) : (options.tintAlpha?.light ?? 0.1);
    const backgrounds = [
      ...surfaces,
      ...surfaces.map((surface) => mixSurface(rgb, surface, alpha)),
      toLinearRgb(foreground),
      // CSS mixes high-precision colours before rasterization; the public hex pair can also be mixed.
      mixSurface(rgb, panel, alpha),
      mixSurface(rasterBrand, quantizeLinearRgb(panel), alpha),
    ];
    // A binary search can land on a half-byte rounding boundary. Bound each channel by its
    // neighbouring byte values, so browser/serialization precision cannot flip a passing result.
    const worstBrand = quantizeLinearRgb(rgb, isDark ? "floor" : "ceil");
    const readable = backgrounds.every(
      (background) =>
        getContrast(rgb, background) >= 4.5 &&
        getContrast(rasterBrand, quantizeLinearRgb(background)) >= 4.5 &&
        getContrast(worstBrand, quantizeLinearRgb(background, isDark ? "ceil" : "floor")) >= 4.5,
    );
    if (!readable || !options.isGrayscaleEnabled) {
      return readable;
    }
    const gray = (color: Color, rounding: "round" | "floor" | "ceil" = "round"): Color => {
      const gamma =
        0.2126 * toGamma(color[0]) + 0.7152 * toGamma(color[1]) + 0.0722 * toGamma(color[2]);
      const channel = toLinear(Math[rounding](gamma * 255) / 255);
      return [channel, channel, channel];
    };
    return backgrounds.every(
      (background) =>
        getContrast(
          gray(rasterBrand, isDark ? "floor" : "ceil"),
          gray(quantizeLinearRgb(background), isDark ? "ceil" : "floor"),
        ) >= 4.55,
    );
  }

  // Preserve the solver precision at the CSS boundary instead of rounding a passing candidate away.
  function toCss(color: Color) {
    return `oklch(${color[0].toFixed(8)} ${color[1].toFixed(8)} ${color[2].toFixed(6)})`;
  }

  // The settings display reports an 8-bit actual colour, separately from the original preference.
  function toHex(color: Color) {
    return `#${toLinearRgb(color)
      .map((value) =>
        Math.round(Math.min(1, Math.max(0, toGamma(value))) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  }

  // Keep the chosen hex as preference data; return accessible light/dark display colours separately.

  const [sourceLight, originalChroma, hue] = hexToOklch(hex);
  const sourceChroma =
    options.isRecommendationEnabled === false ? originalChroma : Math.min(originalChroma, 0.22);
  const lightForeground: Color = [0.985, 0, 0];
  const darkForeground = fitGamut(0.2, Math.min(sourceChroma, 0.04), hue);
  const darkChroma = sourceChroma * (options.isRecommendationEnabled === false ? 1 : 0.72);
  let light = fitGamut(sourceLight, sourceChroma, hue);
  if (!passesContrast(light, lightForeground, false)) {
    let low = 0;
    let high = sourceLight;
    for (let index = 0; index < 28; index++) {
      const middle = (low + high) / 2;
      if (passesContrast(fitGamut(middle, sourceChroma, hue), lightForeground, false)) {
        low = middle;
      } else {
        high = middle;
      }
    }
    light = fitGamut(low, sourceChroma, hue);
  }
  let dark = fitGamut(
    options.isNeutralInverted && sourceChroma === 0
      ? 0.985
      : Math.min(0.9, Math.max(0.62, sourceLight + 0.2)),
    darkChroma,
    hue,
  );
  if (!passesContrast(dark, darkForeground, true)) {
    let low = dark[0];
    let high = 0.99;
    for (let index = 0; index < 28; index++) {
      const middle = (low + high) / 2;
      if (passesContrast(fitGamut(middle, darkChroma, hue), darkForeground, true)) {
        high = middle;
      } else {
        low = middle;
      }
    }
    dark = fitGamut(high, darkChroma, hue);
  }
  const actual = { light: toHex(light), dark: toHex(dark) };
  const recommended = toHex(fitGamut(sourceLight, sourceChroma, hue));
  return {
    css: {
      light: toCss(light),
      lightForeground: toCss(lightForeground),
      dark: toCss(dark),
      darkForeground: toCss(darkForeground),
    },
    actual,
    original: hex,
    recommended,
    isAdjusted: { light: actual.light !== hex, dark: actual.dark !== hex },
  };
}
