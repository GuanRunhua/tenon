import type { TenonThemePreset } from "#/lib/types/tenon-config.types.ts";
export const NATIVE_DESK_THEME_PRESET = {
  tokens: {
    colors: { primary: "#7047eb" },
    materials: {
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
    },
    radius: { basePx: 12, factors: { small: 0.5, item: 0.5, card: 1.25, guest: 1.5, float: 1.5 } },
    colorPolicy: { isNeutralInverted: false },
    typography: { fontFamily: '"Mona Sans VF"' },
    floating: { gapPx: 8, elevation: "raised" },
  },
  components: {
    table: {
      card: { border: "transparent", elevation: "outlined-raised" },
      toolbar: { surface: "panel", hasDivider: true },
    },
    dialog: {
      variant: "sectioned",
      content: { radiusFactor: 1.5 },
      header: { density: "comfortable", surface: "panel" },
      body: { padding: "section" },
      group: { variant: "card-divided" },
    },
    menu: { paddingRem: 0.5, radiusFactor: 1.5 },
    heading: { letterSpacingEm: 0 },
  },
} satisfies TenonThemePreset;
