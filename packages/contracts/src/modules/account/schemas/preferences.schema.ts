import { z } from "zod";

import {
  DEFAULT_BRAND_COLOR,
  DEFAULT_LAYOUT_PREFERENCES,
  DEFAULT_THEME_MODE,
} from "#/modules/account/constants/preferences.constants.ts";

export const themeModeSchema = z.enum(["light", "dark", "system"]);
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
});
export const appearanceSchema = z.strictObject({
  themeMode: themeModeSchema.default(DEFAULT_THEME_MODE),
  brandColor: brandColorSchema.default(DEFAULT_BRAND_COLOR),
  layout: layoutPreferencesSchema.prefault({}),
});

export type ThemeMode = z.infer<typeof themeModeSchema>;
export type Appearance = z.infer<typeof appearanceSchema>;
export type LayoutPreferences = z.infer<typeof layoutPreferencesSchema>;
