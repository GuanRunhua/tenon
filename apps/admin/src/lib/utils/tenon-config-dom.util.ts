import type { TenonConfig } from "#/lib/types/tenon-config.types.ts";

import { DEFAULT_TENON_CONFIG, deriveConfigColors } from "./tenon-config.util.ts";

// This finite mapper is closure-free so the prepaint script and Provider use identical variables.
export function getTenonConfigCss(
  config: TenonConfig,
  roles: ReturnType<typeof deriveConfigColors>,
) {
  const { tokens, components } = config;
  const css: Record<string, string> = {
    "--tn-font-family": tokens.typography.fontFamily,
    "--radius": `${tokens.radius.basePx}px`,
    "--tn-float-radius": `${tokens.radius.basePx * tokens.radius.factors.float}px`,
    "--tn-float-gap": `${tokens.floating.gapPx}px`,
    "--tn-tab-corner": `${Math.min(10, tokens.radius.basePx)}px`,
    "--tn-menu-padding": `${components.menu.paddingRem}rem`,
    "--tn-menu-radius": `${tokens.radius.basePx * components.menu.radiusFactor}px`,
    "--tn-heading-weight": String(components.heading.weight),
    "--tn-heading-spacing": `${components.heading.letterSpacingEm}em`,
    "--tn-dialog-radius": `${tokens.radius.basePx * (components.dialog.content.radiusFactor === "default" ? tokens.radius.factors.card : components.dialog.content.radiusFactor)}px`,
  };
  for (const key of ["small", "item", "card", "guest"] as const) {
    css[`--tn-radius-${key}-factor`] = String(tokens.radius.factors[key]);
  }
  for (const mode of ["light", "dark"] as const) {
    for (const [name, value] of Object.entries(tokens.materials[mode])) {
      css[`--tn-${name}-${mode}`] = `oklch(${value.join(" ")})`;
    }
  }
  for (const [name, role] of Object.entries({
    brand: roles.primary,
    info: roles.info,
    success: roles.success,
    warning: roles.warning,
    error: roles.error,
  })) {
    for (const mode of ["light", "dark"] as const) {
      for (const [slot, value] of Object.entries(role.roleSlots[mode])) {
        css[`--tn-${name}-${slot}-${mode}`] = value;
      }
    }
  }
  // Only the brand has a selection fill and its edge.
  css["--tn-brand-selected-light"] = roles.primary.selected.light;
  css["--tn-brand-selected-dark"] = roles.primary.selected.dark;
  css["--tn-brand-selected-edge-light"] = roles.primary.selectedEdge.light;
  css["--tn-brand-selected-edge-dark"] = roles.primary.selectedEdge.dark;
  return css;
}

// Recipe attributes encode resolved finite values, never a preset identity or preference origin.
export function applyTenonConfig(config: TenonConfig) {
  const root = document.documentElement;
  const { tokens, components } = config;
  root.classList.toggle("dark", config.themeMode === "dark");
  root.style.colorScheme = config.themeMode;
  if (tokens.typography.rootFontSizePx === null) {
    root.style.removeProperty("font-size");
  } else {
    root.style.fontSize = `${tokens.typography.rootFontSizePx}px`;
  }
  for (const [key, value] of Object.entries(
    getTenonConfigCss(config, deriveConfigColors(config)),
  )) {
    root.style.setProperty(key, value);
  }
  const defaultMenu = DEFAULT_TENON_CONFIG.components.menu;
  const attributes = {
    tenonConfig: "",
    menuCustom: String(
      components.menu.paddingRem !== defaultMenu.paddingRem ||
        components.menu.radiusFactor !== defaultMenu.radiusFactor,
    ),
    grayscale: String(tokens.colorPolicy.isGrayscaleEnabled),
    radiusZero: String(tokens.radius.basePx === 0),
    headingSize: components.heading.size,
    floatingElevation: tokens.floating.elevation,
    chromeRounding: components.chrome.rounding,
    chromeBorder: components.chrome.border,
    tableRadius: components.table.card.radius,
    tableBorder: components.table.card.border,
    tableElevation: components.table.card.elevation,
    toolbarSurface: components.table.toolbar.surface,
    toolbarDivider: String(components.table.toolbar.hasDivider),
    tableHeaderSurface: components.table.header.surface,
    tableCellDivider: String(components.table.cell.hasEndDivider),
    dialogVariant: components.dialog.variant,
    dialogRadius: String(components.dialog.content.radiusFactor !== "default"),
    dialogElevation: components.dialog.content.elevation,
    dialogDensity: components.dialog.header.density,
    dialogHeaderSurface: components.dialog.header.surface,
    dialogBodyPadding: components.dialog.body.padding,
    dialogGroup: components.dialog.group.variant,
    dialogFooterSurface: components.dialog.footer.surface,
    dialogButtons: components.dialog.footer.buttons,
  };
  for (const [key, value] of Object.entries(attributes)) {
    root.dataset[key] = value;
  }
}
