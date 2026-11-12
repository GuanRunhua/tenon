// Generated with pnpm db:auth, then normalized for the project database contract.
// After regeneration: keep UUID primary keys with uuidv7() defaults and UUID userId
// foreign keys; use timestamptz for all dates and the epoch-millisecond column
// mapping below for lastRequest; replace JS insert defaults with database defaults and
// rewrite the updatedAt update hook as $onUpdateFn(() => sql`now()`);
// retain NOT NULL/default false on twoFactorEnabled and NOT NULL/default 0 on version;
// give passkeys a NOT NULL created_at default, NOT NULL counter/backed_up and a unique
// credential_id; use the snake_case table factory and index names; move generated
// relations into ../relations.ts.
import { sql } from "drizzle-orm";
import {
  pgTableCreator,
  text,
  customType,
  uuid,
  timestamp,
  boolean,
  integer,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";

const pgTable = pgTableCreator((name) => name, "snake_case");

// Better Auth uses epoch milliseconds; PostgreSQL keeps a timestamptz column.
const epochMilliseconds = customType<{ data: number; driverData: string }>({
  dataType: () => "timestamp with time zone",
  toDriver: (value) => new Date(value).toISOString(),
  fromDriver: (value) => new Date(value).getTime(),
});

export const users = pgTable("users", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean().default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdateFn(() => sql`now()`),
  role: text("role"),
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires", { withTimezone: true }),
  twoFactorEnabled: boolean("two_factor_enabled").default(false).notNull(),
  isSuperAdmin: boolean("is_super_admin").default(false).notNull(),
  isPasswordSetupRequired: boolean("is_password_setup_required").default(false).notNull(),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  version: integer("version").default(0).notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => sql`now()`),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    impersonatedBy: text("impersonated_by"),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => sql`now()`),
  },
  (table) => [index("accounts_user_id_idx").on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => sql`now()`),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const rateLimits = pgTable("rate_limits", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: epochMilliseconds("last_request").notNull(),
});

export const twoFactors = pgTable(
  "two_factors",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: uuid("user_id").notNull(),
    verified: boolean("verified").default(true).notNull(),
    failedVerificationCount: integer("failed_verification_count").default(0).notNull(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "two_factors_user_id_fkey",
    }).onDelete("cascade"),
    index("two_factors_secret_idx").on(table.secret),
    index("two_factors_user_id_idx").on(table.userId),
  ],
);

export const passkeys = pgTable(
  "passkeys",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: uuid("user_id").notNull(),
    credentialID: text("credential_id").notNull().unique("passkeys_credential_id_key"),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    aaguid: text("aaguid"),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "passkeys_user_id_fkey",
    }).onDelete("cascade"),
    index("passkeys_user_id_idx").on(table.userId),
  ],
);
