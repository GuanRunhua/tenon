// The single source of Tenon's design tokens. `scripts/generate-design-tokens.mjs` writes
// `styles/theme.gen.css` and the catalogue table in `docs/admin/design-tokens.md` from it. Pure
// data without imports, so Node's type stripping reads the same file the Admin imports.

export const COLOR_ROLES = ["brand", "info", "success", "warning", "error"] as const;
// The roles a status or tone prop names: every role but the brand.
export type StatusRole = Exclude<(typeof COLOR_ROLES)[number], "brand">;
export const ROLE_SLOTS = [
  "solid",
  "solid-hover",
  "solid-active",
  "on-solid",
  "surface",
  "surface-strong",
  "border",
  "border-strong",
  "fg",
  "icon",
  "icon-strong",
  "fg-muted",
  "fg-muted-strong",
] as const;
// The brand's selection and highlight fill and the edge that selected rows add for an achromatic
// brand (transparent otherwise), beside the slots every role has.
export const BRAND_ONLY_SLOTS = ["selected", "selected-edge"] as const;
export const STRONG_LEVEL_SLOTS = {
  surface: "surface-strong",
  border: "border-strong",
  icon: "icon-strong",
  "fg-muted": "fg-muted-strong",
} as const;
// Neutral has no states of its own: its hover and press read its solid, so an inner neutral tone
// still redeclares every tone slot.
export const NEUTRAL_ALIASES = {
  solid: "--foreground",
  "solid-hover": "--tn-neutral-solid",
  "solid-active": "--tn-neutral-solid",
  "on-solid": "--background",
  surface: "--muted",
  "surface-strong": "--accent",
  border: "--border",
  "border-strong": "--input",
  fg: "--foreground",
  icon: "--muted-foreground",
  "icon-strong": "--muted-foreground",
  "fg-muted": "--muted-foreground",
  "fg-muted-strong": "--muted-foreground",
} as const satisfies Record<(typeof ROLE_SLOTS)[number], string>;

// Each configured material's public name; its private paired values are `--tn-{material}-{mode}`.
export const MATERIALS = {
  background: "--background",
  card: "--card",
  popover: "--popover",
  panel: "--tn-panel",
  canvas: "--tn-canvas",
  muted: "--muted",
  accent: "--accent",
  secondary: "--secondary",
} as const;

// Fixed per-mode values, rebound wherever a root or local region selects its mode.
export const MODE_TOKENS = {
  "float-shadow-color": { light: "oklch(0.3 0.06 262 / 0.08)", dark: "oklch(0 0 0 / 0.32)" },
  "guest-panel": {
    light: "var(--tn-brand-solid)",
    dark: "color-mix(in srgb, var(--tn-brand-solid) 26%, oklch(0.17 0 0))",
  },
  "guest-panel-foreground": { light: "var(--tn-brand-on-solid)", dark: "oklch(0.96 0 0)" },
  "guest-shadow": {
    light:
      "0 1px 2px color-mix(in srgb, var(--tn-brand-solid) 6%, transparent), 0 16px 40px -16px color-mix(in srgb, var(--tn-brand-solid) 28%, transparent)",
    dark: "0 18px 44px -18px oklch(0 0 0 / 0.7)",
  },
  // Dimmer than muted text so the selected Ink label differs by 3.49:1; still 5.12:1 on the panel.
  "chrome-tab-label": { light: "var(--muted-foreground)", dark: "oklch(0.62 0 0)" },
} as const;
// Mode-independent expressions of mode-dependent tokens, resolved on each root or local region.
export const ELEMENT_TOKENS = {
  "float-shadow": "0 8px 28px var(--tn-float-shadow-color)",
  "chrome-tab": "var(--tn-canvas)",
  // A held tab lifts off the row in either mode: a shadow plus a faint edge for dark surfaces.
  "chrome-tab-lift": "0 4px 14px oklch(0 0 0 / 0.22), inset 0 0 0 1px var(--border)",
} as const;
// shadcn's names read Tenon's roles; they stay unprefixed.
export const SHADCN_ALIASES = {
  "--primary": "var(--tn-brand-solid)",
  "--primary-foreground": "var(--tn-brand-on-solid)",
  "--ring": "var(--tn-brand-solid)",
  "--destructive": "var(--tn-error-solid)",
  "--sidebar-primary": "var(--tn-brand-solid)",
  "--sidebar-primary-foreground": "var(--tn-brand-on-solid)",
  // The brand ring, as on other controls; shadcn's grey ring falls below 3:1 on white.
  "--sidebar-ring": "var(--ring)",
  "--sidebar": "var(--tn-panel)",
} as const;
// shadcn's neutral, chart and sidebar values per mode, under shadcn's own names.
export const SHADCN_MODE_VALUES = {
  "--foreground": { light: "oklch(0.145 0 0)", dark: "oklch(0.985 0 0)" },
  "--card-foreground": { light: "oklch(0.145 0 0)", dark: "oklch(0.985 0 0)" },
  "--popover-foreground": { light: "oklch(0.145 0 0)", dark: "oklch(0.985 0 0)" },
  "--secondary-foreground": { light: "oklch(0.205 0 0)", dark: "oklch(0.985 0 0)" },
  // Darker than shadcn's 0.556 so secondary text keeps 4.5:1 on the app layout's grey canvas.
  "--muted-foreground": { light: "oklch(0.52 0 0)", dark: "oklch(0.708 0 0)" },
  "--accent-foreground": { light: "oklch(0.205 0 0)", dark: "oklch(0.985 0 0)" },
  "--border": { light: "oklch(0.922 0 0)", dark: "oklch(1 0 0 / 10%)" },
  "--input": { light: "oklch(0.922 0 0)", dark: "oklch(1 0 0 / 15%)" },
  // Categorical chart slots, brand-independent: blue, magenta, violet, aqua, orange. Magenta and
  // aqua sit below 3:1 on white, so charts using them show values directly.
  "--chart-1": { light: "#2a78d6", dark: "#3987e5" },
  "--chart-2": { light: "#e87ba4", dark: "#d55181" },
  "--chart-3": { light: "#6250d6", dark: "#9085e9" },
  "--chart-4": { light: "#1baf7a", dark: "#199e70" },
  "--chart-5": { light: "#eb6834", dark: "#d95926" },
  "--sidebar-foreground": { light: "oklch(0.145 0 0)", dark: "oklch(0.985 0 0)" },
  "--sidebar-accent": { light: "oklch(0.97 0 0)", dark: "oklch(0.269 0 0)" },
  "--sidebar-accent-foreground": { light: "oklch(0.205 0 0)", dark: "oklch(0.985 0 0)" },
  "--sidebar-border": { light: "oklch(0.922 0 0)", dark: "oklch(1 0 0 / 10%)" },
} as const;
// A local region's sidebar fill follows its configured accent; the root keeps the fixed neutral.
export const SHADCN_REGION_ALIASES = { "--sidebar-accent": "var(--accent)" } as const;
// Tailwind's radius scale, from shadcn's `--radius` and the configured factors.
export const RADIUS_SCALE = {
  sm: "calc(var(--radius) * var(--tn-radius-small-factor))",
  md: "calc(var(--radius) * var(--tn-radius-item-factor))",
  lg: "var(--radius)",
  xl: "calc(var(--radius) * var(--tn-radius-card-factor))",
  "2xl": "calc(var(--radius) * var(--tn-radius-guest-factor))",
  "3xl": "calc(var(--radius) * 2.2)",
  "4xl": "calc(var(--radius) * 2.6)",
} as const;
// Tailwind's font stacks: the configured family, then the Simplified Chinese system faces.
export const FONTS = {
  sans: 'var(--tn-font-family), "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif',
  heading: "var(--font-sans)",
} as const;

// Public tokens that getTenonConfigCss writes on `:root`, besides the paired role and material values.
export const WRITER_TOKENS = {
  "--tn-font-family": "tokens.typography.fontFamily",
  "--tn-float-radius": "tokens.radius.basePx × factors.float",
  "--tn-float-gap": "tokens.floating.gapPx",
  "--tn-tab-corner": "tokens.radius.basePx, at most 10px",
  "--tn-radius-small-factor": "tokens.radius.factors.small",
  "--tn-radius-item-factor": "tokens.radius.factors.item",
  "--tn-radius-card-factor": "tokens.radius.factors.card",
  "--tn-radius-guest-factor": "tokens.radius.factors.guest",
  "--tn-menu-padding": "components.menu.paddingRem",
  "--tn-menu-radius": "tokens.radius.basePx × components.menu.radiusFactor",
  "--tn-heading-weight": "components.heading.weight",
  "--tn-heading-spacing": "components.heading.letterSpacingEm",
  "--tn-dialog-radius": "tokens.radius.basePx × components.dialog.content.radiusFactor",
} as const;

// The ordering in DESIGN.md › Layers; Tailwind has no z-index namespace, so use `z-(--tn-z-popup)`.
export const Z_LAYERS = {
  sticky: 5,
  sidebar: 10,
  footer: 12,
  "page-tabs": 15,
  header: 20,
  subpanel: 30,
  fullscreen: 40,
  popup: 50,
  drag: 60,
  "tab-drag": 80,
} as const;
export const DURATIONS = { hover: "150ms", disclosure: "180ms", panel: "240ms" } as const;
export const EASINGS = {
  // The curve shared by drawers, disclosures and the sidebar collapse.
  panel: "cubic-bezier(0.2, 0.65, 0.3, 1)",
  emphasized: "cubic-bezier(0.65, 0, 0.35, 1)",
} as const;
export const SPACING = {
  // The coarse-pointer target floor: absolute pixels, since rem steps follow the 14-20px root setting.
  touch: "44px",
  // The floor that also grows with larger roots: 44px up to root 16, then the 2.75rem step.
  "touch-fluid": "max(var(--spacing-tn-touch), 2.75rem)",
} as const;
export const SHADOWS = {
  float: "var(--tn-float-shadow)",
  guest: "var(--tn-guest-shadow)",
} as const;
export const COLORS = {
  canvas: "var(--tn-canvas)",
  panel: "var(--tn-panel)",
  "guest-panel": "var(--tn-guest-panel)",
  "guest-panel-foreground": "var(--tn-guest-panel-foreground)",
  // The sidebar's gliding hover, one step lighter than the current item's accent fill (D-734).
  "sidebar-hover": "color-mix(in oklch, var(--sidebar-accent) 50%, var(--sidebar))",
} as const;
// Inline registrations, so each element resolves its own --loading-delay. Each `value` starts with
// its keyframes' name; `keyframes` maps each stop to its declarations, with CSS property names.
export const ANIMATIONS = {
  "navigation-progress": {
    value: "navigation-progress 1.2s cubic-bezier(0.65, 0, 0.35, 1) infinite",
    keyframes: { from: { translate: "-100% 0" }, to: { translate: "300% 0" } },
  },
  // Loading that starts on its own stays hidden, and outside the accessibility tree, until the
  // element's --loading-delay passes; a single Select's input text naming a loading value stays
  // clear for the same delay. Neither is motion, so both still wait under reduced motion.
  "loading-reveal": {
    value: "loading-reveal 0s var(--loading-delay) both",
    keyframes: { from: { visibility: "hidden" } },
  },
  "loading-text-reveal": {
    value: "loading-text-reveal 0s var(--loading-delay) both",
    keyframes: { from: { color: "transparent" } },
  },
} as const;

// Old status names: `--status-{role}-{old}` → `--tn-{role}-{slot}`. The unused standard text tier
// is gone; the Admin reads only the emphasized one, which became `fg`.
export const STATUS_TIER_ALIASES = {
  "standard-surface": "surface",
  "standard-border": "border",
  "standard-icon": "icon",
  "standard-description": "fg-muted",
  "emphasized-surface": "surface-strong",
  "emphasized-border": "border-strong",
  "emphasized-icon": "icon-strong",
  "emphasized-text": "fg",
  "emphasized-description": "fg-muted-strong",
} as const;
// One-release aliases (removed by the 11-13-design-token-alias-removal task): old → new.
export const RENAMED_ALIASES = {
  "--brand": "--tn-brand-solid",
  "--brand-foreground": "--tn-brand-on-solid",
  "--info": "--tn-info-solid",
  "--success": "--tn-success-solid",
  "--warning": "--tn-warning-solid",
  "--canvas": "--tn-canvas",
  "--panel": "--tn-panel",
  "--guest-panel": "--tn-guest-panel",
  "--guest-panel-foreground": "--tn-guest-panel-foreground",
  "--guest-shadow": "--tn-guest-shadow",
  "--float-radius": "--tn-float-radius",
  "--float-gap": "--tn-float-gap",
  "--float-shadow": "--tn-float-shadow",
  "--float-shadow-color": "--tn-float-shadow-color",
  "--tab-corner": "--tn-tab-corner",
  "--chrome-tab": "--tn-chrome-tab",
  "--chrome-tab-label": "--tn-chrome-tab-label",
  "--chrome-tab-lift": "--tn-chrome-tab-lift",
  "--radius-small-factor": "--tn-radius-small-factor",
  "--radius-item-factor": "--tn-radius-item-factor",
  "--radius-card-factor": "--tn-radius-card-factor",
  "--radius-guest-factor": "--tn-radius-guest-factor",
  "--config-menu-padding": "--tn-menu-padding",
  "--config-menu-radius": "--tn-menu-radius",
  "--config-heading-weight": "--tn-heading-weight",
  "--config-heading-spacing": "--tn-heading-spacing",
  "--config-dialog-radius": "--tn-dialog-radius",
  "--appearance-font": "--tn-font-family",
  "--sidebar-move-duration": "--tn-duration-panel",
  "--primary-hover": "--tn-brand-solid-hover",
} as const;
// Old Tailwind registrations, kept for one release with their new registration's value.
export const RENAMED_REGISTRATIONS = {
  "--color-brand": "--color-tn-brand-solid",
  "--color-brand-foreground": "--color-tn-brand-on-solid",
  "--color-info": "--color-tn-info-solid",
  "--color-success": "--color-tn-success-solid",
  "--color-warning": "--color-tn-warning-solid",
  "--color-canvas": "--color-tn-canvas",
  "--color-panel": "--color-tn-panel",
  "--color-guest-panel": "--color-tn-guest-panel",
  "--color-guest-panel-foreground": "--color-tn-guest-panel-foreground",
  "--color-sidebar-hover": "--color-tn-sidebar-hover",
  "--color-primary-hover": "--color-tn-brand-solid-hover",
  "--shadow-float": "--shadow-tn-float",
  "--shadow-guest": "--shadow-tn-guest",
  "--ease-panel": "--ease-tn-panel",
  "--spacing-touch": "--spacing-tn-touch",
  "--spacing-touch-fluid": "--spacing-tn-touch-fluid",
  "--animate-navigation-progress": "--animate-tn-navigation-progress",
  "--animate-loading-reveal": "--animate-tn-loading-reveal",
  "--animate-loading-text-reveal": "--animate-tn-loading-text-reveal",
} as const;

// Catalogue rows, in order; the generator fills each row's token list from the data above.
export const TOKEN_DOCS = [
  {
    group: "seed",
    layer: "Seed",
    setBy: "Presets and appearance settings, as `TenonConfig.tokens`",
    use: "The solver and `getTenonConfigCss` only",
  },
  {
    group: "derived",
    layer: "Derived (private)",
    setBy: "`getTenonConfigCss` on `:root`; defaults in `theme-defaults.gen.css`",
    use: "`theme.gen.css` only",
  },
  {
    group: "roles",
    layer: "Semantic",
    setBy: "`theme.gen.css`, rebound per root and local region",
    use: "Code fixed to one role, through `bg-tn-{role}-{slot}` and the other `tn` colour classes",
  },
  {
    group: "neutral",
    layer: "Semantic",
    setBy: "`theme.gen.css`, pointing at the shadcn neutrals",
    use: "The neutral tone",
  },
  {
    group: "tone",
    layer: "Tone",
    setBy: '`theme.gen.css` on `[data-tone]`; `data-tone-level="strong"` takes the strong slots',
    use: "Components with a status or tone prop, through `bg-tn-tone-surface` and the other tone classes",
  },
  {
    group: "materials",
    layer: "Semantic",
    setBy: "`theme.gen.css`, from the configured materials",
    use: "Surfaces; `bg-tn-canvas`, `bg-tn-panel` and the shadcn classes",
  },
  {
    group: "shadcn",
    layer: "Semantic",
    setBy: "`theme.gen.css`",
    use: "shadcn components and every `primary` use",
  },
  {
    group: "shadcn-values",
    layer: "Semantic",
    setBy:
      "`theme.gen.css`, fixed per mode; inside a local region `--sidebar-accent` reads that region's `--accent`",
    use: "shadcn components and Tenon surfaces, through the shadcn classes",
  },
  {
    group: "mode",
    layer: "Semantic",
    setBy: "`theme.gen.css`, fixed per mode",
    use: "Floating shadows, the guest panel and the page tabs",
  },
  {
    group: "element",
    layer: "Semantic",
    setBy: "`theme.gen.css`, resolved per root and local region",
    use: "Floating panels and the page tabs; elevation recipes override `--tn-float-shadow`",
  },
  {
    group: "writer",
    layer: "Semantic and component",
    setBy: "`getTenonConfigCss` on `:root`, from the config path shown",
    use: "Font, radius and floating geometry; the component recipes in `appearance.css`",
  },
  {
    group: "z",
    layer: "Semantic",
    setBy: "`theme.gen.css` on `:root`",
    use: "`z-(--tn-z-{layer})`, following [Layers](../../apps/admin/DESIGN.md#layers)",
  },
  {
    group: "duration",
    layer: "Semantic",
    setBy: "`theme.gen.css` on `:root`",
    use: "`duration-(--tn-duration-{name})` and `var()` in transitions",
  },
  {
    group: "shadcn-registrations",
    layer: "Semantic",
    setBy: "`theme.gen.css` `@theme inline`, each reading the variable of the same name",
    use: "shadcn and Tailwind colour classes such as `bg-muted` and `text-muted-foreground`",
  },
  {
    group: "radius",
    layer: "Semantic",
    setBy: "`theme.gen.css` `@theme inline`, from `--radius` and the radius factors",
    use: "`rounded-*` classes",
  },
  {
    group: "fonts",
    layer: "Semantic",
    setBy: "`theme.gen.css` `@theme inline`, from `--tn-font-family`",
    use: "`font-sans`, `font-heading`",
  },
  {
    group: "registrations",
    layer: "Semantic",
    setBy: "`theme.gen.css` `@theme` registrations",
    use: "Tailwind classes such as `ease-tn-panel`, `min-h-tn-touch`, `shadow-tn-float`, `bg-tn-sidebar-hover`",
  },
  {
    group: "animation",
    layer: "Semantic",
    setBy: "`theme.constants.ts`, written to `theme.gen.css` `@theme inline` with their keyframes",
    use: "`animate-tn-navigation-progress`; the reveals read the element's `--loading-delay`",
  },
] as const;
