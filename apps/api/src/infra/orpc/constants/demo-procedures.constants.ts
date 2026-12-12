// Adding a route or a grant never extends the public demo's read access.
export const DEMO_READ_PROCEDURES: ReadonlySet<string> = new Set([
  "account.getSignInOptions",
  "account.getTwoFactorStatus",
  "account.listPasskeys",
  "account.listSecurityActivity",
  "account.listSessions",
  "account.me",
  "auditLog.getTarget",
  "auditLog.list",
  "email.getTemplate",
  "email.getTemplatePreview",
  "email.listMessages",
  "email.listTemplates",
  "role.list",
  "user.list",
]);
