import type { TenonThemePreset } from "#/lib/types/tenon-config.types.ts";
export const BASELINE_THEME_PRESET = {
  tokens: {
    colors: { primary: "#171717" },
    materials: {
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
    },
    radius: { basePx: 6, factors: { small: 0.5, item: 0.5, card: 1, guest: 1, float: 1 } },
    colorPolicy: { isNeutralInverted: true },
    typography: { fontFamily: '"Geist Variable"' },
    floating: { gapPx: 0, elevation: "outline" },
  },
  components: {
    chrome: { rounding: "square", border: "solid" },
    table: { card: { radius: "base" }, toolbar: { hasDivider: true } },
    dialog: {
      variant: "sectioned",
      content: { elevation: "bordered-raised" },
      header: { density: "compact" },
      body: { padding: "section" },
      footer: { surface: "card" },
    },
    heading: { letterSpacingEm: 0 },
  },
} satisfies TenonThemePreset;
