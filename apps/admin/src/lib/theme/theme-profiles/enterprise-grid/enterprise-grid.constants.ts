import type { TenonThemePreset } from "#/lib/types/tenon-config.types.ts";
export const ENTERPRISE_GRID_THEME_PRESET = {
  tokens: {
    colors: { primary: "#108846" },
    materials: {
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
    },
    radius: { basePx: 2, factors: { small: 0.5, item: 0, card: 0, guest: 2, float: 2 } },
    colorPolicy: { isNeutralInverted: false },
    typography: { fontFamily: '"IBM Plex Sans"' },
    floating: { gapPx: 0, elevation: "outline" },
  },
  components: {
    chrome: { rounding: "square", border: "solid" },
    table: {
      card: { radius: "none" },
      toolbar: { surface: "panel", hasDivider: true },
      header: { surface: "muted" },
      cell: { hasEndDivider: true },
    },
    dialog: {
      variant: "sectioned",
      content: { radiusFactor: 2 },
      header: { density: "comfortable", surface: "panel" },
      body: { padding: "section" },
      footer: { buttons: "joined" },
    },
    heading: { size: "xl", weight: 400, letterSpacingEm: 0 },
  },
} satisfies TenonThemePreset;
