import { Client } from "pg";
import { beforeAll, expect, it, vi } from "vite-plus/test";

import {
  hashPassword,
  insertCredentialUser,
  verifyPassword,
} from "#/infra/auth/utils/password.util.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { createTestRuntime } from "#test/runtime.ts";

import { createUser, resetUserPassword } from "./user.service.ts";

const HASHING_OPERATIONS = ["create", "resetPassword"] as const;
let runtime: ReturnType<typeof createTestRuntime>;
let initialPasswordHash: string;

beforeAll(async () => {
  runtime = createTestRuntime();
  initialPasswordHash = await hashPassword(runtime.auth, crypto.randomUUID());
  return async () => {
    await runtime.pool.end();
  };
});

it("covers both administrative password hashing operations", () => {
  expect(HASHING_OPERATIONS).toHaveLength(2);
});

it.each(HASHING_OPERATIONS)(
  "holds no business transaction or target lock while user.%s hashes a password",
  async (operation) => {
    const [actor] = await runtime.db
      .insert(users)
      .values({
        name: "Hashing actor",
        email: `${crypto.randomUUID()}@example.test`,
        isSuperAdmin: true,
      })
      .returning({ id: users.id });
    if (!actor) {
      throw new Error("Expected the operation's actor");
    }
    const target = await runtime.db.transaction((tx) =>
      insertCredentialUser(tx, {
        name: "Existing target",
        email: `${crypto.randomUUID()}@example.test`,
        passwordHash: initialPasswordHash,
      }),
    );
    const requestId = crypto.randomUUID();
    const request = {
      actorId: actor.id,
      requestId,
      traceId: "0af7651916cd43dd8448eb211c80319c",
      ipAddress: null,
      userAgent: null,
      log: createLogger({ requestId, level: "error", service: "api", runtime: "node" }),
    };
    const newPassword = crypto.randomUUID();
    const email = `${crypto.randomUUID()}@example.test`;
    const hashing = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const password = (await runtime.auth.$context).password;
    const originalHash = password.hash;
    // Keep the actual hash result pending while a second database connection observes this write.
    vi.spyOn(password, "hash").mockImplementation(async (value) => {
      const hash = await originalHash(value);
      hashing.resolve();
      await release.promise;
      return hash;
    });
    const connection = new Client({ connectionString: runtime.config.DATABASE_URL });
    await connection.connect();
    try {
      const { rows } = await connection.query<{ pid: number }>("select pg_backend_pid() as pid");
      const backend = rows[0];
      if (!backend) {
        throw new Error("Expected the operation's database backend");
      }
      const db = createDb(connection);
      const result = Promise.allSettled([
        operation === "create"
          ? createUser(db, runtime.auth, request, {
              name: "Created while hashing",
              email,
              password: newPassword,
            })
          : resetUserPassword(db, runtime.auth, runtime.config, undefined, request, {
              userId: target.id,
              newPassword,
              isPasswordResetEmailRequested: false,
            }),
      ]);
      try {
        await hashing.promise;
        const activity = await runtime.pool.query<{ inTransaction: boolean }>(
          'select xact_start is not null as "inTransaction" from pg_stat_activity where pid = $1',
          [backend.pid],
        );
        expect.soft(activity.rows).toStrictEqual([{ inTransaction: false }]);
        let availableTargetId: string | undefined;
        if (operation === "resetPassword") {
          // NOWAIT fails immediately if hashing holds the target lock; no timing threshold is involved.
          const available = await runtime.pool.query<{ id: string }>(
            "select id from users where id = $1 for update nowait",
            [target.id],
          );
          availableTargetId = available.rows[0]?.id;
        }
        expect(availableTargetId).toBe(operation === "resetPassword" ? target.id : undefined);
        expect(await runtime.db.query.auditLogs.findMany({ where: { requestId } })).toStrictEqual(
          [],
        );
      } finally {
        release.resolve();
        await result;
      }
      const [completed] = await result;
      if (completed?.status !== "fulfilled") {
        throw new Error("Expected the write to complete after hashing", { cause: completed });
      }
      const credential = await runtime.db.query.accounts.findFirst({
        columns: { password: true },
        where: { userId: completed.value.userId, providerId: "credential" },
      });
      expect(await verifyPassword(runtime.auth, credential?.password ?? "", newPassword)).toBe(
        true,
      );
      expect(
        await runtime.db.query.auditLogs.findMany({
          columns: { outcome: true, action: true, targetId: true },
          where: { requestId },
        }),
      ).toStrictEqual([
        { outcome: "success", action: `user.${operation}`, targetId: completed.value.userId },
      ]);
    } finally {
      await connection.end();
    }
  },
);
