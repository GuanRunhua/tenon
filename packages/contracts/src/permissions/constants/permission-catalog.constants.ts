export const PERMISSIONS = [
  "user.read",
  "user.create",
  "user.update",
  "user.disable",
  "user.delete",
  "user.resetPassword",
] as const;
export type Permission = (typeof PERMISSIONS)[number];
