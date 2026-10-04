export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "#/common/constants/password.constants.ts";
export { passwordSchema } from "#/common/schemas/password.schema.ts";
export { localeSchema } from "#/common/schemas/locale.schema.ts";
export type { Locale } from "#/common/schemas/locale.schema.ts";
export { completePasswordSetupInputSchema } from "#/modules/account/schemas/complete-password-setup.schema.ts";
export type { CompletePasswordSetupInput } from "#/modules/account/schemas/complete-password-setup.schema.ts";
export { updateLocaleInputSchema } from "#/modules/account/schemas/update-locale.schema.ts";
export type { UpdateLocaleInput } from "#/modules/account/schemas/update-locale.schema.ts";
export {
  DEFAULT_BRAND_COLOR,
  DEFAULT_LAYOUT_PREFERENCES,
  DEFAULT_THEME_MODE,
} from "#/modules/account/constants/preferences.constants.ts";
export {
  appearanceSchema,
  themeModeSchema,
  brandColorSchema,
  layoutPreferencesSchema,
} from "#/modules/account/schemas/preferences.schema.ts";
export type {
  Appearance,
  ThemeMode,
  LayoutPreferences,
} from "#/modules/account/schemas/preferences.schema.ts";
export { updatePreferencesInputSchema } from "#/modules/account/schemas/update-preferences.schema.ts";
export type { UpdatePreferencesInput } from "#/modules/account/schemas/update-preferences.schema.ts";
