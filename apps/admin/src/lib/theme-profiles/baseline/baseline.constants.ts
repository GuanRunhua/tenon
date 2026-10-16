import type { ProfileRecipe } from "#/lib/types/theme-profile.types.ts";

export const BASELINE_PROFILE = {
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
  isNeutralInverted: true,
} satisfies ProfileRecipe;
