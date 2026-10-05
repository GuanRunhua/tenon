import { defineRelations } from "drizzle-orm";

import { userPreferences } from "./schema/account.table.ts";
import { auditLogs } from "./schema/audit-log.table.ts";
import { users, sessions, accounts, verifications, rateLimits } from "./schema/auth.table.ts";

export const relations = defineRelations(
  { users, sessions, accounts, verifications, rateLimits, userPreferences, auditLogs },
  (r) => ({
    users: {
      preferences: r.one.userPreferences({
        from: r.users.id,
        to: r.userPreferences.userId,
      }),
      sessions: r.many.sessions({
        from: r.users.id,
        to: r.sessions.userId,
      }),
      accounts: r.many.accounts({
        from: r.users.id,
        to: r.accounts.userId,
      }),
      auditLogs: r.many.auditLogs({
        from: r.users.id,
        to: r.auditLogs.actorId,
      }),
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
    accounts: {
      user: r.one.users({
        from: r.accounts.userId,
        to: r.users.id,
      }),
    },
    auditLogs: {
      actor: r.one.users({ from: r.auditLogs.actorId, to: r.users.id }),
    },
  }),
);
