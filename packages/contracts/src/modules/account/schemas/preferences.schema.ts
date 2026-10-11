import { z } from "zod";

import {
  DEFAULT_APPEARANCE_OPTIONS,
  DEFAULT_BRAND_COLOR,
  DEFAULT_LAYOUT_PREFERENCES,
  DEFAULT_THEME_MODE,
} from "#/modules/account/constants/preferences.constants.ts";

import { formPreferencesSchema } from "./form-preferences.schema.ts";

export const themeModeSchema = z.enum(["light", "dark", "system"]);
export const themeProfileSchema = z.enum([
  "tenon-original",
  "native-desk",
  "baseline",
  "enterprise-grid",
]);
export const brandColorSchema = z.string().regex(/^#[0-9a-f]{6}$/);

// Patch fields have no defaults: omission must never overwrite a stored preference.
export const layoutPreferencesFieldsSchema = z.strictObject({
  tabs: z.boolean(),
  tabStyle: z.enum(["browser", "solid", "underline"]),
  breadcrumb: z.boolean(),
  pageTransition: z.enum(["none", "fade", "fade-up", "fade-scale"]),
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
});
export const layoutPreferencesSchema = z.strictObject({
  tabs: layoutPreferencesFieldsSchema.shape.tabs.default(DEFAULT_LAYOUT_PREFERENCES.tabs),
  tabStyle: layoutPreferencesFieldsSchema.shape.tabStyle.default(
    DEFAULT_LAYOUT_PREFERENCES.tabStyle,
  ),
  breadcrumb: layoutPreferencesFieldsSchema.shape.breadcrumb.default(
    DEFAULT_LAYOUT_PREFERENCES.breadcrumb,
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

export const appearanceOptionsFieldsSchema = z.strictObject({
  infoColor: brandColorSchema,
  successColor: brandColorSchema,
  warningColor: brandColorSchema,
  errorColor: brandColorSchema,
  isColorRecommendationEnabled: z.boolean(),
  isInfoFollowingPrimary: z.boolean(),
  isGrayscaleEnabled: z.boolean(),
  isDarkSidebarEnabled: z.boolean(),
  fontSize: z.int().min(14).max(20).nullable(),
  radius: z.int().min(0).max(16).multipleOf(2),
  themeProfile: themeProfileSchema,
  isThemeSwitchVisible: z.boolean(),
  isLanguageSwitchVisible: z.boolean(),
  isNavigationSearchVisible: z.boolean(),
  isWatermarkEnabled: z.boolean(),
  watermarkText: watermarkTextSchema,
  hasWatermarkAccountName: z.boolean(),
  hasWatermarkTime: z.boolean(),
});
export const appearanceOptionsSchema = z.strictObject({
  infoColor: appearanceOptionsFieldsSchema.shape.infoColor.default(
    DEFAULT_APPEARANCE_OPTIONS.infoColor,
  ),
  successColor: appearanceOptionsFieldsSchema.shape.successColor.default(
    DEFAULT_APPEARANCE_OPTIONS.successColor,
  ),
  warningColor: appearanceOptionsFieldsSchema.shape.warningColor.default(
    DEFAULT_APPEARANCE_OPTIONS.warningColor,
  ),
  errorColor: appearanceOptionsFieldsSchema.shape.errorColor.default(
    DEFAULT_APPEARANCE_OPTIONS.errorColor,
  ),
  isColorRecommendationEnabled:
    appearanceOptionsFieldsSchema.shape.isColorRecommendationEnabled.default(
      DEFAULT_APPEARANCE_OPTIONS.isColorRecommendationEnabled,
    ),
  isInfoFollowingPrimary: appearanceOptionsFieldsSchema.shape.isInfoFollowingPrimary.default(
    DEFAULT_APPEARANCE_OPTIONS.isInfoFollowingPrimary,
  ),
  isGrayscaleEnabled: appearanceOptionsFieldsSchema.shape.isGrayscaleEnabled.default(
    DEFAULT_APPEARANCE_OPTIONS.isGrayscaleEnabled,
  ),
  isDarkSidebarEnabled: appearanceOptionsFieldsSchema.shape.isDarkSidebarEnabled.default(
    DEFAULT_APPEARANCE_OPTIONS.isDarkSidebarEnabled,
  ),
  fontSize: appearanceOptionsFieldsSchema.shape.fontSize.default(
    DEFAULT_APPEARANCE_OPTIONS.fontSize,
  ),
  radius: appearanceOptionsFieldsSchema.shape.radius.default(DEFAULT_APPEARANCE_OPTIONS.radius),
  themeProfile: appearanceOptionsFieldsSchema.shape.themeProfile.default(
    DEFAULT_APPEARANCE_OPTIONS.themeProfile,
  ),
  isThemeSwitchVisible: appearanceOptionsFieldsSchema.shape.isThemeSwitchVisible.default(
    DEFAULT_APPEARANCE_OPTIONS.isThemeSwitchVisible,
  ),
  isLanguageSwitchVisible: appearanceOptionsFieldsSchema.shape.isLanguageSwitchVisible.default(
    DEFAULT_APPEARANCE_OPTIONS.isLanguageSwitchVisible,
  ),
  isNavigationSearchVisible: appearanceOptionsFieldsSchema.shape.isNavigationSearchVisible.default(
    DEFAULT_APPEARANCE_OPTIONS.isNavigationSearchVisible,
  ),
  isWatermarkEnabled: appearanceOptionsFieldsSchema.shape.isWatermarkEnabled.default(
    DEFAULT_APPEARANCE_OPTIONS.isWatermarkEnabled,
  ),
  watermarkText: appearanceOptionsFieldsSchema.shape.watermarkText.default(
    DEFAULT_APPEARANCE_OPTIONS.watermarkText,
  ),
  hasWatermarkAccountName: appearanceOptionsFieldsSchema.shape.hasWatermarkAccountName.default(
    DEFAULT_APPEARANCE_OPTIONS.hasWatermarkAccountName,
  ),
  hasWatermarkTime: appearanceOptionsFieldsSchema.shape.hasWatermarkTime.default(
    DEFAULT_APPEARANCE_OPTIONS.hasWatermarkTime,
  ),
});

export const appearanceSchema = z.strictObject({
  ...appearanceOptionsSchema.shape,
  form: formPreferencesSchema.prefault({}),
  themeMode: themeModeSchema.default(DEFAULT_THEME_MODE),
  brandColor: brandColorSchema.default(DEFAULT_BRAND_COLOR),
  layout: layoutPreferencesSchema.prefault({}),
});

export type ThemeMode = z.infer<typeof themeModeSchema>;
export type Appearance = z.infer<typeof appearanceSchema>;
export type LayoutPreferences = z.infer<typeof layoutPreferencesSchema>;

export type ThemeProfile = z.infer<typeof themeProfileSchema>;
export type AppearanceOptions = z.infer<typeof appearanceOptionsSchema>;
