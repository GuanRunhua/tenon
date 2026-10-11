export const AUTHORIZATION = {
  /** Require no business privilege; protected policy authentication still applies. */
  NONE: "none",
  /** Require the account's super-administrator flag. */
  SUPER_ADMIN: "super-admin",
} as const;
