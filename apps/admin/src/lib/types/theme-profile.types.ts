export type Color = readonly [number, number, number];

// Every preset lists the materials in this order, so `Object.values` and `Object.entries` read the
// same sequence for each.
export type Materials = {
  background: Color;
  card: Color;
  popover: Color;
  panel: Color;
  canvas: Color;
  muted: Color;
  accent: Color;
  secondary: Color;
};

export type ProfileRecipe = {
  brandColor: string;
  radius: number;
  light: Materials;
  dark: Materials;
  radii: { small: number; item: number; card: number; guest: number; float: number };
  isNeutralInverted: boolean;
};
