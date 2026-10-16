import type { ProfileRecipe } from "#/lib/types/theme-profile.types.ts";

export const ENTERPRISE_GRID_PROFILE = {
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
  isNeutralInverted: false,
} satisfies ProfileRecipe;
