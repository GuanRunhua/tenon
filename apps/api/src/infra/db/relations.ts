import { defineRelations } from "drizzle-orm";

import { userPreferences } from "./schema/account.table.ts";
import { auditLogs } from "./schema/audit-log.table.ts";
import {
  users,
  sessions,
  accounts,
  verifications,
  rateLimits,
  twoFactors,
  passkeys,
} from "./schema/auth.table.ts";
import { emailEvents, emailMessages, emailTemplateVersions } from "./schema/email.table.ts";
import { roles, rolePermissions, userRoles } from "./schema/role.table.ts";

export const relations = defineRelations(
  {
    users,
    sessions,
    accounts,
    verifications,
    rateLimits,
    twoFactors,
    passkeys,
    userPreferences,
    auditLogs,
    roles,
    rolePermissions,
    userRoles,
    emailMessages,
    emailTemplateVersions,
    emailEvents,
  },
  (r) => ({
    users: {
      userRoles: r.many.userRoles({ from: r.users.id, to: r.userRoles.userId }),
      preferences: r.one.userPreferences({
        from: r.users.id,
        to: r.userPreferences.userId,
      }),
      sessions: r.many.sessions({
        from: r.users.id,
        to: r.sessions.userId,
      }),
      twoFactors: r.many.twoFactors({ from: r.users.id, to: r.twoFactors.userId }),
      passkeys: r.many.passkeys({ from: r.users.id, to: r.passkeys.userId }),
      accounts: r.many.accounts({
        from: r.users.id,
        to: r.accounts.userId,
      }),
      auditLogs: r.many.auditLogs({
        from: r.users.id,
        to: r.auditLogs.actorId,
      }),
      emailMessages: r.many.emailMessages({ from: r.users.id, to: r.emailMessages.userId }),
    },
    roles: {
      permissions: r.many.rolePermissions({ from: r.roles.id, to: r.rolePermissions.roleId }),
      userRoles: r.many.userRoles({ from: r.roles.id, to: r.userRoles.roleId }),
    },
    rolePermissions: { role: r.one.roles({ from: r.rolePermissions.roleId, to: r.roles.id }) },
    userRoles: {
      role: r.one.roles({ from: r.userRoles.roleId, to: r.roles.id }),
      user: r.one.users({ from: r.userRoles.userId, to: r.users.id }),
    },
    userPreferences: {
      user: r.one.users({ from: r.userPreferences.userId, to: r.users.id }),
    },
    sessions: {
      user: r.one.users({
        from: r.sessions.userId,
        to: r.users.id,
      }),
    },
    twoFactors: { user: r.one.users({ from: r.twoFactors.userId, to: r.users.id }) },
    passkeys: { user: r.one.users({ from: r.passkeys.userId, to: r.users.id }) },
    accounts: {
      user: r.one.users({
        from: r.accounts.userId,
        to: r.users.id,
      }),
    },
    auditLogs: {
      actor: r.one.users({ from: r.auditLogs.actorId, to: r.users.id }),
    },
    emailTemplateVersions: {
      messages: r.many.emailMessages({
        from: r.emailTemplateVersions.contentHash,
        to: r.emailMessages.templateContentHash,
      }),
    },
    emailMessages: {
      templateVersion: r.one.emailTemplateVersions({
        from: r.emailMessages.templateContentHash,
        to: r.emailTemplateVersions.contentHash,
      }),
      user: r.one.users({ from: r.emailMessages.userId, to: r.users.id }),
      events: r.many.emailEvents({ from: r.emailMessages.id, to: r.emailEvents.emailMessageId }),
    },
    emailEvents: {
      message: r.one.emailMessages({
        from: r.emailEvents.emailMessageId,
        to: r.emailMessages.id,
      }),
    },
  }),
);
