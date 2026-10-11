import type { ColorSurfaces } from "#/lib/utils/color-core.util.ts";
import type { ThemeProfile } from "@tenon/contracts/schemas";

type Color = readonly [number, number, number];
const ORIGINAL_LIGHT = {
  background: [1, 0, 0],
  card: [1, 0, 0],
  popover: [1, 0, 0],
  panel: [1, 0, 0],
  canvas: [0.972, 0.004, 262],
  muted: [0.97, 0, 0],
  accent: [0.97, 0, 0],
  secondary: [0.97, 0, 0],
} satisfies Record<string, Color>;
const ORIGINAL_DARK = {
  background: [0.145, 0, 0],
  card: [0.205, 0, 0],
  popover: [0.205, 0, 0],
  panel: [0.185, 0.003, 262],
  canvas: [0.115, 0.004, 262],
  muted: [0.269, 0, 0],
  accent: [0.269, 0, 0],
  secondary: [0.269, 0, 0],
} satisfies Record<string, Color>;
type Materials = Record<keyof typeof ORIGINAL_LIGHT, Color>;
type ProfileRecipe = {
  brandColor: string;
  radius: number;
  light: Materials;
  dark: Materials;
  radii: { small: number; item: number; card: number; guest: number; float: number };
};

// Finite visual systems share component/state owners; only presentation and bundle values vary.
export const THEME_PROFILES = {
  "tenon-original": {
    brandColor: "#245fd4",
    radius: 10,
    light: ORIGINAL_LIGHT,
    dark: ORIGINAL_DARK,
    radii: { small: 0.6, item: 0.8, card: 1.4, guest: 1.8, float: 1.6 },
  },
  "native-desk": {
    brandColor: "#7047eb",
    radius: 12,
    light: {
      background: [0.988, 0.003, 300],
      card: [1, 0, 0],
      popover: [1, 0, 0],
      panel: [0.995, 0.002, 300],
      canvas: [0.963, 0.008, 300],
      muted: [0.946, 0.007, 300],
      accent: [0.946, 0.007, 300],
      secondary: [0.946, 0.007, 300],
    },
    dark: {
      background: [0.15, 0.01, 300],
      card: [0.215, 0.012, 300],
      popover: [0.245, 0.012, 300],
      panel: [0.205, 0.012, 300],
      canvas: [0.13, 0.01, 300],
      muted: [0.28, 0.014, 300],
      accent: [0.28, 0.014, 300],
      secondary: [0.28, 0.014, 300],
    },
    radii: { small: 0.5, item: 0.5, card: 1.25, guest: 1.5, float: 1.5 },
  },
  baseline: {
    brandColor: "#171717",
    radius: 6,
    light: {
      background: [1, 0, 0],
      card: [1, 0, 0],
      popover: [1, 0, 0],
      panel: [1, 0, 0],
      canvas: [1, 0, 0],
      muted: [0.97, 0, 0],
      accent: [0.97, 0, 0],
      secondary: [0.97, 0, 0],
    },
    dark: {
      background: [0.145, 0, 0],
      card: [0.16, 0, 0],
      popover: [0.205, 0, 0],
      panel: [0.16, 0, 0],
      canvas: [0.145, 0, 0],
      muted: [0.25, 0, 0],
      accent: [0.25, 0, 0],
      secondary: [0.25, 0, 0],
    },
    radii: { small: 0.5, item: 0.5, card: 1, guest: 1, float: 1 },
  },
  "enterprise-grid": {
    brandColor: "#108846",
    radius: 2,
    light: {
      background: [1, 0, 0],
      card: [1, 0, 0],
      popover: [1, 0, 0],
      panel: [0.98, 0.002, 165],
      canvas: [0.955, 0.004, 165],
      muted: [0.935, 0.004, 165],
      accent: [0.935, 0.004, 165],
      secondary: [0.935, 0.004, 165],
    },
    dark: {
      background: [0.145, 0.004, 165],
      card: [0.205, 0.006, 165],
      popover: [0.25, 0.006, 165],
      panel: [0.185, 0.006, 165],
      canvas: [0.12, 0.004, 165],
      muted: [0.28, 0.006, 165],
      accent: [0.28, 0.006, 165],
      secondary: [0.28, 0.006, 165],
    },
    radii: { small: 0.5, item: 0, card: 0, guest: 2, float: 2 },
  },
} satisfies Record<ThemeProfile, ProfileRecipe>;

// Contrast is evaluated against every material a role can actually encounter, including portals.
export function getProfileSurfaces(profile: ThemeProfile): ColorSurfaces {
  const recipe = THEME_PROFILES[profile];
  return {
    light: Object.values(recipe.light),
    dark: Object.values(recipe.dark),
    lightPanel: recipe.light.panel,
    darkPanel: recipe.dark.panel,
  };
}
