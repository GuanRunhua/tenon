import type { ProfileRecipe } from "#/lib/types/theme-profile.types.ts";

export const TENON_ORIGINAL_PROFILE = {
  brandColor: "#245fd4",
  radius: 10,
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
  radii: { small: 0.6, item: 0.8, card: 1.4, guest: 1.8, float: 1.6 },
  isNeutralInverted: false,
} satisfies ProfileRecipe;
