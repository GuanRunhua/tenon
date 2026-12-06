import { z } from "zod";

import {
  DEFAULT_BRAND_COLOR,
  DEFAULT_LAYOUT_PREFERENCES,
  DEFAULT_THEME_MODE,
} from "#/modules/account/constants/preferences.constants.ts";

import { formPreferencesSchema } from "./form-preferences.schema.ts";

export const themeModeSchema = z.enum(["light", "dark", "system"]);
export const themePresetSchema = z.enum([
  "tenon-original",
  "native-desk",
  "baseline",
  "enterprise-grid",
]);
export const brandColorSchema = z.string().regex(/^#[0-9a-f]{6}$/);
export const layoutPreferencesFieldsSchema = z.strictObject({
  isTabBarVisible: z.boolean(),
  tabStyle: z.enum(["browser", "solid", "underline"]),
  isBreadcrumbVisible: z.boolean(),
  // Legacy IDs remain readable; rendering owns their effective aliases.
  pageTransition: z.enum([
    "none",
    "fade",
    "slide",
    "push",
    "zoom",
    "iris",
    "wipe",
    "bands",
    "stack",
    "flow",
    "chop",
    "random",
    "fade-up",
    "fade-scale",
  ]),
  tabMaxWidth: z.int().min(120).max(320).multipleOf(8),
  // canvas: page tabs on their own panel above content on the canvas; panel: content in one panel.
  contentSurface: z.enum(["canvas", "panel"]),
  navigationMode: z.enum([
    "vertical",
    "horizontal",
    "top-hybrid-header-first",
    "top-hybrid-sidebar-first",
    "vertical-mix",
    "vertical-hybrid-header-first",
  ]),
  headerHeight: z.int().min(48).max(80).multipleOf(4),
  sidebarExpandedWidth: z.int().min(200).max(320).multipleOf(8),
  sidebarCollapsedWidth: z.int().min(64).max(96).multipleOf(8),
  subpanelWidth: z.int().min(200).max(320).multipleOf(8),
  isSubpanelPinned: z.boolean(),
  scrollMode: z.enum(["content", "layout"]),
  isHeaderAndTabsFixed: z.boolean(),
  tabHeight: z.int().min(28).max(56).multipleOf(2).nullable(),
  isMiddleClickCloseEnabled: z.boolean(),
  isTabRestorationEnabled: z.boolean(),
  isFooterVisible: z.boolean(),
  footerMinHeight: z.int().min(32).max(96).multipleOf(4),
  isFooterFixed: z.boolean(),
  hasBreadcrumbIcons: z.boolean(),
  isDarkSidebarEnabled: z.boolean(),
  isThemeSwitchVisible: z.boolean(),
  isLanguageSwitchVisible: z.boolean(),
  isNavigationSearchVisible: z.boolean(),
});
export const layoutPreferencesSchema = z.strictObject({
  isTabBarVisible: layoutPreferencesFieldsSchema.shape.isTabBarVisible.default(
    DEFAULT_LAYOUT_PREFERENCES.isTabBarVisible,
  ),
  tabStyle: layoutPreferencesFieldsSchema.shape.tabStyle.default(
    DEFAULT_LAYOUT_PREFERENCES.tabStyle,
  ),
  isBreadcrumbVisible: layoutPreferencesFieldsSchema.shape.isBreadcrumbVisible.default(
    DEFAULT_LAYOUT_PREFERENCES.isBreadcrumbVisible,
  ),
  pageTransition: layoutPreferencesFieldsSchema.shape.pageTransition.default(
    DEFAULT_LAYOUT_PREFERENCES.pageTransition,
  ),
  tabMaxWidth: layoutPreferencesFieldsSchema.shape.tabMaxWidth.default(
    DEFAULT_LAYOUT_PREFERENCES.tabMaxWidth,
  ),
  contentSurface: layoutPreferencesFieldsSchema.shape.contentSurface.default(
    DEFAULT_LAYOUT_PREFERENCES.contentSurface,
  ),
  navigationMode: layoutPreferencesFieldsSchema.shape.navigationMode.default(
    DEFAULT_LAYOUT_PREFERENCES.navigationMode,
  ),
  headerHeight: layoutPreferencesFieldsSchema.shape.headerHeight.default(
    DEFAULT_LAYOUT_PREFERENCES.headerHeight,
  ),
  sidebarExpandedWidth: layoutPreferencesFieldsSchema.shape.sidebarExpandedWidth.default(
    DEFAULT_LAYOUT_PREFERENCES.sidebarExpandedWidth,
  ),
  sidebarCollapsedWidth: layoutPreferencesFieldsSchema.shape.sidebarCollapsedWidth.default(
    DEFAULT_LAYOUT_PREFERENCES.sidebarCollapsedWidth,
  ),
  subpanelWidth: layoutPreferencesFieldsSchema.shape.subpanelWidth.default(
    DEFAULT_LAYOUT_PREFERENCES.subpanelWidth,
  ),
  isSubpanelPinned: layoutPreferencesFieldsSchema.shape.isSubpanelPinned.default(
    DEFAULT_LAYOUT_PREFERENCES.isSubpanelPinned,
  ),
  scrollMode: layoutPreferencesFieldsSchema.shape.scrollMode.default(
    DEFAULT_LAYOUT_PREFERENCES.scrollMode,
  ),
  isHeaderAndTabsFixed: layoutPreferencesFieldsSchema.shape.isHeaderAndTabsFixed.default(
    DEFAULT_LAYOUT_PREFERENCES.isHeaderAndTabsFixed,
  ),
  tabHeight: layoutPreferencesFieldsSchema.shape.tabHeight.default(
    DEFAULT_LAYOUT_PREFERENCES.tabHeight,
  ),
  isMiddleClickCloseEnabled: layoutPreferencesFieldsSchema.shape.isMiddleClickCloseEnabled.default(
    DEFAULT_LAYOUT_PREFERENCES.isMiddleClickCloseEnabled,
  ),
  isTabRestorationEnabled: layoutPreferencesFieldsSchema.shape.isTabRestorationEnabled.default(
    DEFAULT_LAYOUT_PREFERENCES.isTabRestorationEnabled,
  ),
  isFooterVisible: layoutPreferencesFieldsSchema.shape.isFooterVisible.default(
    DEFAULT_LAYOUT_PREFERENCES.isFooterVisible,
  ),
  footerMinHeight: layoutPreferencesFieldsSchema.shape.footerMinHeight.default(
    DEFAULT_LAYOUT_PREFERENCES.footerMinHeight,
  ),
  isFooterFixed: layoutPreferencesFieldsSchema.shape.isFooterFixed.default(
    DEFAULT_LAYOUT_PREFERENCES.isFooterFixed,
  ),
  hasBreadcrumbIcons: layoutPreferencesFieldsSchema.shape.hasBreadcrumbIcons.default(
    DEFAULT_LAYOUT_PREFERENCES.hasBreadcrumbIcons,
  ),
  isDarkSidebarEnabled: layoutPreferencesFieldsSchema.shape.isDarkSidebarEnabled.default(
    DEFAULT_LAYOUT_PREFERENCES.isDarkSidebarEnabled,
  ),
  isThemeSwitchVisible: layoutPreferencesFieldsSchema.shape.isThemeSwitchVisible.default(
    DEFAULT_LAYOUT_PREFERENCES.isThemeSwitchVisible,
  ),
  isLanguageSwitchVisible: layoutPreferencesFieldsSchema.shape.isLanguageSwitchVisible.default(
    DEFAULT_LAYOUT_PREFERENCES.isLanguageSwitchVisible,
  ),
  isNavigationSearchVisible: layoutPreferencesFieldsSchema.shape.isNavigationSearchVisible.default(
    DEFAULT_LAYOUT_PREFERENCES.isNavigationSearchVisible,
  ),
});
// Input limits count Unicode code points, with CRLF treated as one line break.
export const watermarkTextSchema = z.string().superRefine((text, context) => {
  if (Array.from(text).length > 100) {
    context.addIssue({ code: "too_big", origin: "string", maximum: 100, inclusive: true });
  }
  if (text.split(/\r\n|\r|\n/).length > 3) {
    context.addIssue({ code: "custom", message: "Watermark text exceeds three lines" });
  }
});

// Config and preferences share these serializable leaves, except `font`, which Admin resolves to the
// config's CSS family; patches never acquire defaults.
export const roleColorsFieldsSchema = z.strictObject({
  primary: brandColorSchema,
  info: brandColorSchema,
  success: brandColorSchema,
  warning: brandColorSchema,
  error: brandColorSchema,
});
export const colorPolicyFieldsSchema = z.strictObject({
  isColorRecommendationEnabled: z.boolean(),
  isInfoFollowingPrimary: z.boolean(),
  isGrayscaleEnabled: z.boolean(),
});
export const typographyFieldsSchema = z.strictObject({
  rootFontSizePx: z.int().min(14).max(20).nullable(),
  // null follows the theme preset's font.
  font: z.enum(["geist", "manrope", "figtree"]).nullable(),
});
export const radiusFieldsSchema = z.strictObject({ basePx: z.int().min(0).max(24).multipleOf(2) });
export const watermarkFieldsSchema = z.strictObject({
  isEnabled: z.boolean(),
  text: watermarkTextSchema,
  hasAccountName: z.boolean(),
  hasTime: z.boolean(),
});
// Per-leaf defaults complete reads while Form deliberately remains sparse.
export const personalTokensSchema = z.strictObject({
  colors: z
    .strictObject({
      primary: roleColorsFieldsSchema.shape.primary.default(DEFAULT_BRAND_COLOR),
      info: roleColorsFieldsSchema.shape.info.default("#0284c7"),
      success: roleColorsFieldsSchema.shape.success.default("#108846"),
      warning: roleColorsFieldsSchema.shape.warning.default("#d97706"),
      error: roleColorsFieldsSchema.shape.error.default("#dc2626"),
    })
    .prefault({}),
  colorPolicy: z
    .strictObject({
      isColorRecommendationEnabled:
        colorPolicyFieldsSchema.shape.isColorRecommendationEnabled.default(true),
      isInfoFollowingPrimary: colorPolicyFieldsSchema.shape.isInfoFollowingPrimary.default(true),
      isGrayscaleEnabled: colorPolicyFieldsSchema.shape.isGrayscaleEnabled.default(false),
    })
    .prefault({}),
  typography: z
    .strictObject({
      rootFontSizePx: typographyFieldsSchema.shape.rootFontSizePx.default(null),
      font: typographyFieldsSchema.shape.font.default(null),
    })
    .prefault({}),
  radius: z.strictObject({ basePx: radiusFieldsSchema.shape.basePx.default(10) }).prefault({}),
});
export const watermarkSchema = z.strictObject({
  isEnabled: watermarkFieldsSchema.shape.isEnabled.default(false),
  text: watermarkFieldsSchema.shape.text.default("Tenon"),
  hasAccountName: watermarkFieldsSchema.shape.hasAccountName.default(false),
  hasTime: watermarkFieldsSchema.shape.hasTime.default(false),
});
export const personalComponentsSchema = z.strictObject({ watermark: watermarkSchema.prefault({}) });
export const preferencesSchema = z.strictObject({
  themePreset: themePresetSchema.default("tenon-original"),
  themeMode: themeModeSchema.default(DEFAULT_THEME_MODE),
  tokens: personalTokensSchema.prefault({}),
  components: personalComponentsSchema.prefault({}),
  layout: layoutPreferencesSchema.prefault({}),
  form: formPreferencesSchema.prefault({}),
});
export type ThemeMode = z.infer<typeof themeModeSchema>;
export type ThemePresetId = z.infer<typeof themePresetSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
export type LayoutPreferences = z.infer<typeof layoutPreferencesSchema>;
