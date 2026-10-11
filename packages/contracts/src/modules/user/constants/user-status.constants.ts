export const USER_STATUS = {
  ACTIVE: "active",
  PASSWORD_SETUP_REQUIRED: "password-setup-required",
  DISABLED: "disabled",
  DELETED: "deleted",
} as const;

export const USER_STATUSES: readonly (typeof USER_STATUS)[keyof typeof USER_STATUS][] =
  Object.values(USER_STATUS);
