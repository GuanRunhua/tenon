import { isDeepStrictEqual } from "node:util";

import { ne, not, or, sql } from "drizzle-orm";

import {
  DEMO_ACTOR_ID,
  DEMO_EMAIL,
  DEMO_PASSWORD,
} from "#/infra/auth/constants/demo-identity.constants.ts";
import { DEMO_SESSION_TOKEN_PREFIX, isDemoActor } from "#/infra/auth/utils/demo-session.util.ts";
import type { Db } from "#/infra/db/db.factory.ts";
import { userPreferences } from "#/infra/db/schema/account.table.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import {
  accounts,
  passkeys,
  rateLimits,
  sessions,
  twoFactors,
  users,
  verifications,
} from "#/infra/db/schema/auth.table.ts";
import { emailEvents, emailMessages } from "#/infra/db/schema/email.table.ts";
import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
import { rolePermissions, roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { getDemoFixtureId, getDemoFixtureScope } from "#/infra/db/utils/demo-fixture-scope.util.ts";
import { PERMISSION } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";
import { emailTemplates } from "@tenon/email-templates";
import { TenonInternalException } from "@tenon/exceptions";

const READ_PERMISSIONS = [
  PERMISSION.USER.READ,
  PERMISSION.ROLE.READ,
  PERMISSION.AUDIT_LOG.READ,
  PERMISSION.EMAIL.READ,
];
const DEMO_ROLES = [
  {
    key: "demo-visitor",
    name: { en: "Demo visitor", "zh-CN": "演示访客" },
    permissions: READ_PERMISSIONS,
  },
  {
    key: "support",
    name: { en: "Support", "zh-CN": "客户支持" },
    permissions: [PERMISSION.USER.READ, PERMISSION.USER.UPDATE],
  },
  {
    key: "auditor",
    name: { en: "Auditor", "zh-CN": "审计员" },
    permissions: [PERMISSION.AUDIT_LOG.READ],
  },
  {
    key: "communications",
    name: { en: "Communications", "zh-CN": "通知运营" },
    permissions: [PERMISSION.EMAIL.READ],
  },
  {
    key: "archived-reviewer",
    name: { en: "Archived reviewer", "zh-CN": "已归档审核员" },
    permissions: [],
  },
] satisfies { key: string; name: { en: string; "zh-CN": string }; permissions: Permission[] }[];
const FIRST_NAMES = ["Alex", "Avery", "Cameron", "Drew", "Jamie", "Morgan", "Reese", "Robin"];
const LAST_NAMES = ["Brooks", "Chen", "Ellis", "Ito", "Kim", "Nguyen", "Rivera", "Singh"];
const SUPPORTED_TEMPLATES = Object.entries(emailTemplates);

// The fixed date range and reserved IDs keep independent seed runs comparable.
function getSampleTime(index: number) {
  return new Date(Date.UTC(2026, 11, 10 - Math.floor(index / 8), 9, (index % 8) * 5));
}

// The CLI may never seed an ordinary development database or a remote host.
export function requireLocalDemoDatabase(connectionString: string) {
  const target = new URL(connectionString);
  if (
    !["postgres:", "postgresql:"].includes(target.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    target.pathname !== "/tenon_demo" ||
    target.search ||
    target.hash
  ) {
    throw new TenonInternalException({
      message: "Demo seed requires the local tenon_demo database",
    });
  }
}

// Compare complete rows without relying on PostgreSQL return order, including composite keys.
function matchesSamples<Row extends object>(stored: Row[], samples: NoInfer<Row>[]) {
  return isDeepStrictEqual(new Set(stored), new Set(samples));
}

// An initial seed commits all sample rows at once. A rerun validates the target but changes no rows.
export async function seedDemo(
  db: Db,
  password: {
    hash: (password: string) => Promise<string>;
    verify: (data: { hash: string; password: string }) => Promise<boolean>;
  },
) {
  const time = getSampleTime(100);
  const userDefaults = {
    image: null,
    role: null,
    banned: false,
    banReason: null,
    banExpires: null,
    twoFactorEnabled: false,
    isSuperAdmin: false,
    version: 0,
    emailVerified: true,
  };
  const visitor = {
    ...userDefaults,
    id: DEMO_ACTOR_ID,
    email: DEMO_EMAIL,
    name: "Demo Visitor",
    createdAt: time,
    updatedAt: time,
    isPasswordSetupRequired: false,
    lastSignInAt: null,
    disabledAt: null,
    deletedAt: null,
  };
  const credential = {
    id: getDemoFixtureId(0x5000),
    userId: DEMO_ACTOR_ID,
    accountId: DEMO_ACTOR_ID,
    providerId: "credential",
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
    scope: null,
    createdAt: time,
    updatedAt: time,
  };
  const sampleUsers = FIRST_NAMES.flatMap((first, group) =>
    LAST_NAMES.map((last, member) => {
      const index = group * LAST_NAMES.length + member;
      const time = getSampleTime(index + 48);
      return {
        ...userDefaults,
        id: getDemoFixtureId(index + 2),
        name: `${first} ${last}`,
        email: `${first.toLowerCase()}.${last.toLowerCase()}@example.test`,
        createdAt: time,
        updatedAt: time,
        lastSignInAt: index % 4 === 0 ? null : getSampleTime(index + 16),
        isPasswordSetupRequired: index % 11 === 0,
        disabledAt: index % 13 === 7 ? getSampleTime(index) : null,
        deletedAt: index % 17 === 12 ? getSampleTime(index) : null,
      };
    }),
  );
  const sampleRoles = DEMO_ROLES.map(({ key, name }, index) => ({
    id: getDemoFixtureId(0x1000 + index),
    key,
    name,
    version: 0,
    createdAt: getSampleTime(100),
    updatedAt: getSampleTime(100),
    deletedAt: key === "archived-reviewer" ? getSampleTime(0) : null,
  }));
  const permissions = DEMO_ROLES.flatMap((role, index) =>
    role.permissions.map((permission) => ({
      roleId: getDemoFixtureId(0x1000 + index),
      permission,
    })),
  );
  const memberships = sampleUsers.flatMap((user, index) => {
    const roleIds = user.deletedAt ? [] : [getDemoFixtureId(0x1001 + (index % 3))];
    if (!user.deletedAt && index % 5 === 0 && index % 3 !== 1) {
      roleIds.push(getDemoFixtureId(0x1002));
    }
    return roleIds.map((roleId) => ({ roleId, userId: user.id, createdAt: user.createdAt }));
  });
  memberships.push({
    roleId: getDemoFixtureId(0x1000),
    userId: DEMO_ACTOR_ID,
    createdAt: getSampleTime(100),
  });
  const sampleAudits = sampleUsers.map((user, index) => {
    const signIn = index % 3 === 0;
    return {
      id: getDemoFixtureId(0x2000 + index),
      actorId: DEMO_ACTOR_ID,
      action: signIn ? "user.signIn" : "user.update",
      targetType: "user",
      targetId: signIn ? DEMO_ACTOR_ID : user.id,
      outcome: "success" as const,
      errorCode: null,
      occurredAt: getSampleTime(index),
      requestId: `demo-audit-${index + 1}`,
      ipAddress: `192.0.2.${index + 10}`,
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
      details: signIn
        ? {}
        : { changes: { name: { from: `${user.name} (sample)`, to: user.name } } },
    };
  });
  const roleAudits = sampleRoles.map((role, index) => ({
    id: getDemoFixtureId(0x2100 + index),
    actorId: DEMO_ACTOR_ID,
    action: role.deletedAt ? "role.delete" : "role.create",
    targetType: "role",
    targetId: role.id,
    outcome: "success" as const,
    occurredAt: getSampleTime(index + 68),
    errorCode: null,
    ipAddress: null,
    userAgent: null,
    requestId: `demo-role-${index + 1}`,
    details: { key: role.key },
  }));
  const sampleMessages = sampleUsers.slice(0, 32).flatMap((user, index) => {
    const template = SUPPORTED_TEMPLATES[index % SUPPORTED_TEMPLATES.length];
    if (!template) {
      throw new TenonInternalException({ message: "No demo email template" });
    }
    const [templateKey, { contentHash }] = template;
    const failed = index % 5 === 0;
    return [
      {
        id: getDemoFixtureId(0x3000 + index),
        userId: user.id,
        recipient: user.email,
        templateKey,
        templateContentHash: contentHash,
        locale: index % 2 ? "zh-CN" : "en",
        status: failed ? "failed" : "sent",
        failureKind: failed ? "rejected" : null,
        failureCode: failed ? "sample-rejected" : null,
        attempts: 1,
        providerMessageId: failed ? null : `demo-message-${index + 1}`,
        idempotencyKey: `demo-send-${index + 1}`,
        requestId: `demo-mail-${index + 1}`,
        commitHash: "demo-fixtures",
        createdAt: getSampleTime(index),
        finishedAt: getSampleTime(index),
      } satisfies typeof emailMessages.$inferInsert,
    ];
  });
  const sampleEvents = sampleMessages.flatMap((message, index) =>
    message.status === "failed"
      ? []
      : [
          {
            id: getDemoFixtureId(0x4000 + index),
            emailMessageId: message.id,
            type: index % 7 === 0 ? "bounced" : "delivered",
            providerEventId: `demo-event-${index + 1}`,
            occurredAt: message.createdAt,
            createdAt: message.createdAt,
            reasonType: null,
            reasonSubType: null,
            reason: index % 7 === 0 ? "Sample recipient unavailable" : null,
          } satisfies typeof emailEvents.$inferInsert,
        ],
  );

  const allUsers = [visitor, ...sampleUsers];
  const allAudits = [...sampleAudits, ...roleAudits];

  return db.transaction(async (tx) => {
    await tx.execute(sql`lock table ${users} in share row exclusive mode`);
    const scopedTables = [users, accounts, roles, auditLogs, emailMessages, emailEvents];
    // A transaction has one PostgreSQL client; check each scope before issuing the next query.
    for (const table of scopedTables) {
      if (await tx.$count(table, not(getDemoFixtureScope(table.id)))) {
        throw new TenonInternalException({
          message: "Refusing to seed a database with non-demo data",
        });
      }
    }
    for (const table of [
      verifications,
      passkeys,
      twoFactors,
      idempotencyRecords,
      userPreferences,
    ]) {
      if (await tx.$count(table)) {
        throw new TenonInternalException({
          message: "Refusing to seed a database with non-demo data",
        });
      }
    }
    const actor = await tx.query.users.findFirst({ where: { id: DEMO_ACTOR_ID } });
    const unexpectedSessions = await tx.$count(
      sessions,
      actor
        ? or(
            ne(sessions.userId, DEMO_ACTOR_ID),
            sql`left(${sessions.token}, ${DEMO_SESSION_TOKEN_PREFIX.length}) <> ${DEMO_SESSION_TOKEN_PREFIX}`,
          )
        : undefined,
    );

    if (unexpectedSessions || (!actor && (await tx.$count(rateLimits)))) {
      throw new TenonInternalException({
        message: "Refusing to seed a database with non-demo data",
      });
    }
    const versions = await tx.query.emailTemplateVersions.findMany({
      columns: { contentHash: true },
    });
    if (
      SUPPORTED_TEMPLATES.some(
        ([, template]) => !versions.some((version) => version.contentHash === template.contentHash),
      )
    ) {
      throw new TenonInternalException({
        message: "Register current email templates before seeding the demo",
      });
    }
    if (actor) {
      const storedAccounts = await tx.select().from(accounts).limit(2);
      const hash = storedAccounts[0]?.password;
      if (
        !isDemoActor(actor, DEMO_ACTOR_ID) ||
        !hash ||
        !matchesSamples(storedAccounts, [{ ...credential, password: hash }]) ||
        !(await password.verify({ hash, password: DEMO_PASSWORD })) ||
        !matchesSamples(await tx.select().from(users), allUsers) ||
        !matchesSamples(await tx.select().from(roles), sampleRoles) ||
        !matchesSamples(await tx.select().from(rolePermissions), permissions) ||
        !matchesSamples(await tx.select().from(userRoles), memberships) ||
        !matchesSamples(await tx.select().from(auditLogs), allAudits) ||
        !matchesSamples(await tx.select().from(emailMessages), sampleMessages) ||
        !matchesSamples(await tx.select().from(emailEvents), sampleEvents)
      ) {
        throw new TenonInternalException({
          message: "Demo seed is incomplete or altered; use a new empty demo database",
        });
      }
      return false;
    }
    for (const table of [...scopedTables, rolePermissions, userRoles]) {
      if (await tx.$count(table)) {
        throw new TenonInternalException({ message: "Refusing to seed a nonempty database" });
      }
    }
    await tx.insert(users).values(allUsers);
    await tx
      .insert(accounts)
      .values({ ...credential, password: await password.hash(DEMO_PASSWORD) });
    await tx.insert(roles).values(sampleRoles);
    await tx.insert(rolePermissions).values(permissions);
    await tx.insert(userRoles).values(memberships);
    await tx.insert(auditLogs).values(allAudits);
    await tx.insert(emailMessages).values(sampleMessages);
    await tx.insert(emailEvents).values(sampleEvents);
    return true;
  });
}
