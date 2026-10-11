export const USER_PERMISSION = {
  /** View user lists and details. */
  READ: "user.read",
  /** Create users and send password setup emails. */
  CREATE: "user.create",
  /** Update user information. */
  UPDATE: "user.update",
  /** Disable or enable users. */
  DISABLE: "user.disable",
  /** Delete or restore users. */
  DELETE: "user.delete",
  /** Reset user passwords. */
  RESET_PASSWORD: "user.resetPassword",
} as const;
