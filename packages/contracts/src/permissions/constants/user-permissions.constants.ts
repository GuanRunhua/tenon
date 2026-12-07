export const USER_PERMISSION = {
  /** View user lists and details. */
  READ: "user.read",
  /** Create users and send their welcome emails. */
  CREATE: "user.create",
  /** Update user information. */
  UPDATE: "user.update",
  /** Disable or enable users; disabling also signs them out everywhere. */
  DISABLE: "user.disable",
  /** Sign users out of every device without disabling them. */
  REVOKE_SESSIONS: "user.revokeSessions",
  /** Delete or restore users. */
  DELETE: "user.delete",
} as const;
