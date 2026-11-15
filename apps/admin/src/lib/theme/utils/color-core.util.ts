import type { Materials } from "#/lib/theme/types/theme-profile.types.ts";

type SeparatedSlots = Record<"solid" | "fg" | "icon" | "icon-strong", string>;
type ColorOptions = {
  surfaces?: { light: Materials; dark: Materials };
  isGrayscaleEnabled?: boolean;
  isNeutralInverted?: boolean;
  isRecommendationEnabled?: boolean;
  tintAlpha?: { light: number; dark: number };
  statusRole?: "error" | "success";
  // The other role's slots this role's text and icons keep apart from: warning for error, then
  // that error for warning (Q38, Q43).
  separateFrom?: { light: SeparatedSlots; dark: SeparatedSlots };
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

  // These materials mirror the defaults in theme-defaults.gen.css; a regression test reads that
  // stylesheet to detect drift.
  const surfaces: { light: Materials; dark: Materials } = options.surfaces ?? {
    light: {
      background: [1, 0, 0],
      card: [1, 0, 0],
      popover: [1, 0, 0],
      panel: [1, 0, 0],
      canvas: [0.972, 0.004, 262],
      muted: [0.97, 0, 0],
      accent: [0.97, 0, 0],
      secondary: [0.97, 0, 0],
    },
    dark: {
      background: [0.145, 0, 0],
      card: [0.205, 0, 0],
      popover: [0.205, 0, 0],
      panel: [0.185, 0.003, 262],
      canvas: [0.115, 0.004, 262],
      muted: [0.269, 0, 0],
      accent: [0.269, 0, 0],
      secondary: [0.269, 0, 0],
    },
  };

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
    const materials = isDark ? surfaces.dark : surfaces.light;
    const linearSurfaces = Object.values(materials).map(toLinearRgb);
    const panel = toLinearRgb(materials.panel);
    const alpha = isDark ? (options.tintAlpha?.dark ?? 0.18) : (options.tintAlpha?.light ?? 0.1);
    const backgrounds = [
      ...linearSurfaces,
      ...linearSurfaces.map((surface) => mixSurface(rgb, surface, alpha)),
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

  // The page text colour; a regression test keeps this mirror on the generated --foreground token.
  function getForeground(isDark: boolean): Color {
    return [isDark ? 0.985 : 0.145, 0, 0];
  }

  // Check the actual filter's gamma-encoded grayscale as well as CSS and raster colours. The left
  // colour is the ink: darker in light mode, lighter in dark mode.
  function getReadableContrast(left: Color, right: Color, isDark: boolean) {
    const rgb = toLinearRgb(left);
    const background = toLinearRgb(right);
    const raster = quantizeLinearRgb(rgb, isDark ? "floor" : "ceil");
    const rasterBackground = quantizeLinearRgb(background, isDark ? "ceil" : "floor");
    const measured = Math.min(getContrast(rgb, background), getContrast(raster, rasterBackground));
    if (!options.isGrayscaleEnabled) {
      return measured;
    }
    const gray = (color: Color, rounding: "floor" | "ceil"): Color => {
      const gamma =
        0.2126 * toGamma(color[0]) + 0.7152 * toGamma(color[1]) + 0.0722 * toGamma(color[2]);
      const channel = toLinear(Math[rounding](gamma * 255) / 255);
      return [channel, channel, channel];
    };
    return Math.min(
      measured,
      getContrast(
        gray(raster, isDark ? "floor" : "ceil"),
        gray(rasterBackground, isDark ? "ceil" : "floor"),
      ),
    );
  }

  // OKLab distance, the measure of the selected fill's and the error/warning separation floors.
  function getDistance([leftL, leftC, leftH]: Color, [rightL, rightC, rightH]: Color) {
    const radians = Math.PI / 180;
    return Math.hypot(
      leftL - rightL,
      leftC * Math.cos(leftH * radians) - rightC * Math.cos(rightH * radians),
      leftC * Math.sin(leftH * radians) - rightC * Math.sin(rightH * radians),
    );
  }

  // Read back a colour this solver serialized with toCss.
  function readCss(css: string): Color {
    const [lightness = 0, chroma = 0, angle = 0] = css.slice(6, -1).split(" ").map(Number);
    return [lightness, chroma, angle];
  }

  // Shared feedback tiers opt in without changing the legacy strong/soft palette.
  function deriveStatusTier(isDark: boolean, isEmphasized: boolean) {
    const standardLevel = {
      light: 0.968,
      chroma: 0.16,
      cap: 0.016,
      border: 0.86,
      borderChroma: 0.45,
      borderCap: 0.065,
      mix: 0.15,
      borderMix: 0.36,
    };
    const emphasizedLevel =
      options.statusRole === "error"
        ? {
            light: 0.9,
            chroma: 0.7,
            cap: 0.15,
            border: 0.7,
            borderChroma: 0.95,
            borderCap: Infinity,
            mix: 0.34,
            borderMix: 0.7,
          }
        : {
            light: 0.945,
            chroma: 0.5,
            cap: 0.1,
            border: 0.8,
            borderChroma: 0.75,
            borderCap: Infinity,
            mix: 0.2,
            borderMix: 0.5,
          };
    // Success keeps a brighter, more saturated standard step than the shared cap (D-803).
    const standard =
      options.statusRole === "success"
        ? { ...standardLevel, light: 0.972, chroma: 0.34, cap: 0.034, mix: 0.19 }
        : standardLevel;
    const level = isEmphasized ? emphasizedLevel : standard;
    // Pale warm standard tiers turn toward yellow, as published scales do (Tailwind amber 58° to
    // 95°), so warning reads cream and stays apart from error; the turn fades in from red (27°)
    // and out at yellow (85°), continuous at every hue.
    const surfaceHue = isEmphasized
      ? hue
      : hue + Math.min(1, Math.max(0, (hue - 27) / 31)) * Math.max(0, 85 - hue) * 0.45;
    const descriptionLightness =
      options.statusRole === "error" ? { light: 0.4, dark: 0.8 } : { light: 0.52, dark: 0.708 };
    const description: Color = [
      isDark ? descriptionLightness.dark : descriptionLightness.light,
      0,
      0,
    ];
    const foreground = getForeground(isDark);
    const materials = isDark ? surfaces.dark : surfaces.light;
    // A standard tone below the red and orange gamut cusp keeps their chroma apart in dark mode.
    const tone = fitGamut(isEmphasized ? 0.8 : 0.72, sourceChroma, surfaceHue);
    const panel = surfaces.dark.panel;
    const mix = (amount: number) => {
      const angle = (color: Color) => (color[2] * Math.PI) / 180;
      const a =
        panel[1] * Math.cos(angle(panel)) * (1 - amount) + tone[1] * Math.cos(angle(tone)) * amount;
      const b =
        panel[1] * Math.sin(angle(panel)) * (1 - amount) + tone[1] * Math.sin(angle(tone)) * amount;
      return fitGamut(
        panel[0] * (1 - amount) + tone[0] * amount,
        Math.hypot(a, b),
        ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
      );
    };
    const surfaceChroma = Math.min(sourceChroma * level.chroma, level.cap);
    let surface = isDark ? mix(level.mix) : fitGamut(level.light, surfaceChroma, surfaceHue);
    const border = isDark
      ? mix(level.borderMix)
      : fitGamut(
          level.border,
          Math.min(sourceChroma * level.borderChroma, level.borderCap),
          surfaceHue,
        );
    const contrast = (left: Color, right: Color) => getReadableContrast(left, right, isDark);
    for (
      let index = 0;
      index < 200 && (contrast(description, surface) < 4.6 || contrast(foreground, surface) < 4.6);
      index++
    ) {
      surface = fitGamut(
        isDark ? Math.max(0.1, surface[0] - 0.005) : Math.min(0.999, surface[0] + 0.002),
        surface[1],
        surface[2],
      );
    }
    // Dark titles and icons start from the strong dark colour, so close hues such as error and
    // warning stay apart; the floors below only change lightness.
    let icon = isDark ? dark : fitGamut(Math.min(sourceLight, 0.68), sourceChroma, hue);
    let text = isDark ? dark : fitGamut(0.5, sourceChroma, hue);
    const accentChroma = isDark ? darkChroma : sourceChroma;
    for (let index = 0; index < 200 && contrast(icon, surface) < 3.1; index++) {
      icon = fitGamut(
        isDark ? Math.min(0.99, icon[0] + 0.005) : Math.max(0.1, icon[0] - 0.005),
        accentChroma,
        hue,
      );
    }
    // Text also reads as coloured text on the page and on cards.
    for (
      let index = 0;
      index < 200 &&
      (contrast(text, surface) < 4.6 ||
        contrast(text, materials.background) < 4.5 ||
        contrast(text, materials.card) < 4.5);
      index++
    ) {
      text = fitGamut(
        isDark ? Math.min(0.99, text[0] + 0.005) : Math.max(0.1, text[0] - 0.005),
        accentChroma,
        hue,
      );
    }
    return { surface, border, icon, text, description };
  }

  // Hover and press shift lightness away from the page, or toward it for a solid near the far end
  // (Q41); chroma yields at the gamut edge (Q39), and on-solid keeps 4.5:1 or the solid stays.
  function deriveSolidState(solid: Color, onSolid: Color, isDark: boolean, level: 1 | 2) {
    const step = (isDark ? 0.03 : 0.05) * level;
    const away = isDark ? 1 : -1;
    const isNearEnd = isDark ? solid[0] > 0.9 : solid[0] < 0.3;
    for (const direction of isNearEnd ? [-away, away] : [away, -away]) {
      const lightness = solid[0] + direction * step;
      if (lightness >= 0.02 && lightness <= 0.98) {
        const state = fitGamut(lightness, solid[1], solid[2]);
        if (getReadableContrast(state, onSolid, isDark) >= 4.5) {
          return state;
        }
      }
    }
    return solid;
  }

  // The selection fill (Q37, Q44): the solid's hue at a chroma floor, at the lightness nearest the
  // standard surface that stays ΔE 0.04 from the hover fill and the panel and keeps page text, the
  // solid and fg at 4.5:1; the chroma rises to 0.06 when no lightness passes.
  function deriveSelected(isDark: boolean, solid: Color, surface: Color, fg: Color) {
    const { muted, panel } = isDark ? surfaces.dark : surfaces.light;
    const inks = [getForeground(isDark), solid, fg];
    const cap = solid[1] < 0.02 ? 0 : 0.06;
    const floor = Math.min(Math.max(surface[1], solid[1] * 0.25), cap);
    // A 0.002 lightness grid, nearest the surface first; ties keep the lower lightness.
    const lightnesses = Array.from({ length: 448 }, (_, index) => 0.1 + index * 0.002).sort(
      (left, right) => Math.abs(left - surface[0]) - Math.abs(right - surface[0]),
    );
    for (let step = 0; floor + step * 0.004 <= cap + 1e-9; step++) {
      for (const lightness of lightnesses) {
        const fill = fitGamut(lightness, floor + step * 0.004, solid[2]);
        if (
          getDistance(fill, muted) >= 0.04 &&
          getDistance(fill, panel) >= 0.04 &&
          inks.every((ink) => getReadableContrast(ink, fill, isDark) >= 4.5)
        ) {
          return fill;
        }
      }
    }
    return fitGamut(surface[0], floor, solid[2]);
  }

  // Error/warning separation (Q38, Q43): widen the OKLab gap to the other role's colour by chroma,
  // then hue (error toward red, warning toward yellow, at most 8°), then lightness away from it,
  // each step only while it widens the gap and the colour stays readable.
  function separateSlot(
    color: Color,
    other: Color,
    target: number,
    isReadable: (candidate: Color) => boolean,
  ) {
    let current = color;
    const apply = (move: (from: Color, index: number) => Color | undefined) => {
      for (let index = 0; index < 40 && getDistance(current, other) < target; index++) {
        const next = move(current, index);
        if (!next || getDistance(next, other) <= getDistance(current, other) || !isReadable(next)) {
          return;
        }
        current = next;
      }
    };
    apply((from) => fitGamut(from[0], from[1] + 0.004, from[2]));
    const turn = options.statusRole === "error" ? -1 : 1;
    const chroma = current[1];
    apply((from, index) =>
      index < 8 ? fitGamut(from[0], chroma, (from[2] + turn + 360) % 360) : undefined,
    );
    const lift = color[0] <= other[0] ? -0.004 : 0.004;
    apply((from) => fitGamut(from[0] + lift, from[1], from[2]));
    return current;
  }

  // One mode's public slots: the solid and its states, two surface levels with their text and
  // icons, and the selection fill.
  function deriveRoleSlots(isDark: boolean) {
    const standard = deriveStatusTier(isDark, false);
    const strong = deriveStatusTier(isDark, true);
    const solid = isDark ? dark : light;
    const onSolid = isDark ? darkForeground : lightForeground;
    const materials = isDark ? surfaces.dark : surfaces.light;
    const readsAt = (floor: number, backgrounds: readonly Color[]) => (candidate: Color) =>
      backgrounds.every(
        (background) => getReadableContrast(candidate, background, isDark) >= floor,
      );
    let fg = strong.text;
    let icon = standard.icon;
    let iconStrong = strong.icon;
    const other = options.separateFrom?.[isDark ? "dark" : "light"];
    if (other) {
      const target = Math.max(0.1, getDistance(solid, readCss(other.solid)));
      const isPageReadable = readsAt(4.5, [materials.background, materials.card]);
      const isFgReadable = readsAt(4.6, [standard.surface, strong.surface]);
      fg = separateSlot(
        fg,
        readCss(other.fg),
        target,
        (candidate) => isFgReadable(candidate) && isPageReadable(candidate),
      );
      icon = separateSlot(
        icon,
        readCss(other.icon),
        target,
        readsAt(3.1, [standard.surface, materials.popover]),
      );
      iconStrong = separateSlot(
        iconStrong,
        readCss(other["icon-strong"]),
        target,
        readsAt(3.1, [strong.surface, materials.popover]),
      );
    }
    return {
      slots: {
        solid: toCss(solid),
        "solid-hover": toCss(deriveSolidState(solid, onSolid, isDark, 1)),
        "solid-active": toCss(deriveSolidState(solid, onSolid, isDark, 2)),
        "on-solid": toCss(onSolid),
        surface: toCss(standard.surface),
        "surface-strong": toCss(strong.surface),
        border: toCss(standard.border),
        "border-strong": toCss(strong.border),
        fg: toCss(fg),
        icon: toCss(icon),
        "icon-strong": toCss(iconStrong),
        "fg-muted": toCss(standard.description),
        "fg-muted-strong": toCss(strong.description),
      },
      selected: toCss(deriveSelected(isDark, solid, standard.surface, strong.text)),
      // An achromatic brand's selected fill differs from hover by lightness alone, so selected rows
      // add a brand edge (Q44, D-817); a tinted fill needs none.
      selectedEdge: solid[1] < 0.02 ? toCss(solid) : "transparent",
    };
  }
  const lightSlots = deriveRoleSlots(false);
  const darkSlots = deriveRoleSlots(true);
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
    roleSlots: { light: lightSlots.slots, dark: darkSlots.slots },
    // Published for the brand only.
    selected: { light: lightSlots.selected, dark: darkSlots.selected },
    selectedEdge: { light: lightSlots.selectedEdge, dark: darkSlots.selectedEdge },
  };
}
