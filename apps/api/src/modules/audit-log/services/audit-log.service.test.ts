import { eq } from "drizzle-orm";
import { beforeAll, expect, expectTypeOf, inject, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import type {
  UserAuditChanges,
  UserAuditOperationMetadata,
  UserAuditedOperationResult,
} from "#/modules/user/types/user-audit.types.ts";
import { createTestDatabase } from "#test/database.ts";
import { createTestRuntime } from "#test/runtime.ts";
import type { UserTarget } from "@tenon/contracts";
import {
  TENON_ERRORS,
  TenonBusinessException,
  TenonConflictException,
  TenonForbiddenException,
  TenonInternalException,
  TenonNotFoundException,
  TenonUnauthorizedException,
  TenonValidationException,
} from "@tenon/exceptions";

import * as auditService from "./audit-log.service.ts";

let runtime: ReturnType<typeof createTestRuntime>;

it("preserves explicit changes, success details and failure details through the audit signature", () => {
  type RunUserOperation = typeof auditService.runAuditedOperation<
    UserTarget,
    UserAuditChanges,
    {
      isWelcomeEmailRequested?: boolean;
      isPasswordResetEmailRequested?: boolean;
      isTwoFactorCleared?: boolean;
      removedPasskeyCount?: number;
      revokedSessionCount?: number;
      undoneAuditId?: string;
    },
    { email: string }
  >;
  expectTypeOf<Parameters<RunUserOperation>[2]>().toEqualTypeOf<UserAuditOperationMetadata>();
  expectTypeOf<Awaited<ReturnType<Parameters<RunUserOperation>[3]>>>().toEqualTypeOf<
    UserAuditedOperationResult<UserTarget>
  >();
  expectTypeOf<ReturnType<RunUserOperation>>().toEqualTypeOf<Promise<UserTarget>>();
});

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  return async () => {
    await runtime.pool.end();
    await database.drop();
  };
});

// Each operation has distinct actor, target and request IDs; temporary constraints stay in this file's database.
async function createOperation() {
  const [actor, target] = await runtime.db
    .insert(users)
    .values([
      { name: "Audit actor", email: `${crypto.randomUUID()}@example.test` },
      { name: "Before", email: `${crypto.randomUUID()}@example.test` },
    ])
    .returning({ id: users.id, email: users.email });
  if (!actor || !target) {
    throw new Error("Expected isolated audit fixtures");
  }
  const diagnostics: { message: string; error?: unknown; action?: unknown }[] = [];
  const log: Logger = {
    child: () => log,
    error: (message, fields) => diagnostics.push({ message, ...fields }),
    warn: () => {},
    info: () => {},
    debug: () => {},
  };
  return {
    actor,
    target,
    diagnostics,
    request: {
      actorId: actor.id,
      requestId: crypto.randomUUID(),
      traceId: "0af7651916cd43dd8448eb211c80319c",
      ipAddress: "192.0.2.240",
      userAgent: "Audit integration test",
      log,
    },
  };
}

it("commits one precise success record with the business change and returns the operation result", async () => {
  const { actor, target, request, diagnostics } = await createOperation();
  const result = await auditService.runAuditedOperation(
    runtime.db,
    request,
    {
      action: "user.update",
      targetType: "user",
      targetId: target.id,
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      await tx.update(users).set({ name: "After" }).where(eq(users.id, target.id));
      return { result: { userId: target.id }, changes: { name: { from: "Before", to: "After" } } };
    },
  );
  expectTypeOf(result).toEqualTypeOf<UserTarget>();
  expect(result).toStrictEqual({ userId: target.id });
  expect(
    await runtime.db.query.users.findFirst({ columns: { name: true }, where: { id: target.id } }),
  ).toStrictEqual({ name: "After" });
  const records = await runtime.db.query.auditLogs.findMany({
    where: { requestId: request.requestId },
  });
  expect(records).toHaveLength(1);
  const entry = records[0];
  if (!entry) {
    throw new Error("Expected a success audit record");
  }
  const { id, occurredAt, ...record } = entry;
  expect(id[14]).toBe("7");
  expect(occurredAt).toBeInstanceOf(Date);
  expect(record).toStrictEqual({
    actorId: actor.id,
    action: "user.update",
    targetType: "user",
    targetId: target.id,
    outcome: "success",
    errorCode: null,
    requestId: request.requestId,
    ipAddress: "192.0.2.240",
    userAgent: "Audit integration test",
    details: { changes: { name: { from: "Before", to: "After" } } },
  });
  expect(diagnostics).toStrictEqual([]);
});

it("records a newly generated target ID and only success details supplied after creation", async () => {
  const { request } = await createOperation();
  const email = `${crypto.randomUUID()}@example.test`;
  const result = await auditService.runAuditedOperation(
    runtime.db,
    request,
    {
      action: "user.create",
      targetType: "user",
      failureDetails: { email },
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      const [created] = await tx
        .insert(users)
        .values({ name: "Created", email })
        .returning({ id: users.id });
      if (!created) {
        throw new Error("Expected a generated target");
      }
      return {
        result: { userId: created.id },
        targetId: created.id,
        changes: { name: { from: null, to: "Created" }, email: { from: null, to: email } },
        details: { isWelcomeEmailRequested: true },
      };
    },
  );
  const records = await runtime.db.query.auditLogs.findMany({
    columns: { targetId: true, details: true },
    where: { requestId: request.requestId },
  });
  expect(records).toStrictEqual([
    {
      targetId: result.userId,
      details: {
        changes: { name: { from: null, to: "Created" }, email: { from: null, to: email } },
        isWelcomeEmailRequested: true,
      },
    },
  ]);
});

const BUSINESS_REJECTIONS = [
  { error: new TenonNotFoundException(TENON_ERRORS.NOT_FOUND), code: "NOT_FOUND" },
  { error: new TenonForbiddenException(TENON_ERRORS.USER_PROTECTED), code: "USER_PROTECTED" },
  {
    error: new TenonConflictException(TENON_ERRORS.USER_STATE_CONFLICT),
    code: "USER_STATE_CONFLICT",
  },
  { error: new TenonBusinessException(TENON_ERRORS.PASSWORD_REUSED), code: "PASSWORD_REUSED" },
];

it("covers every auditable business rejection kind", () => {
  expect(BUSINESS_REJECTIONS).toHaveLength(4);
});

it.each(BUSINESS_REJECTIONS)(
  "rolls back the change then retains one failure record for $code",
  async ({ error, code }) => {
    const { target, request, diagnostics } = await createOperation();
    await expect(
      auditService.runAuditedOperation(
        runtime.db,
        request,
        {
          action: "user.update",
          targetType: "user",
          targetId: target.id,
        } satisfies UserAuditOperationMetadata,
        async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
          await tx.update(users).set({ name: "Must roll back" }).where(eq(users.id, target.id));
          throw error;
        },
      ),
    ).rejects.toBe(error);
    expect(
      await runtime.db.query.users.findFirst({ columns: { name: true }, where: { id: target.id } }),
    ).toStrictEqual({ name: "Before" });
    expect(
      await runtime.db.query.auditLogs.findMany({
        columns: { outcome: true, errorCode: true, targetId: true, details: true },
        where: { requestId: request.requestId },
      }),
    ).toStrictEqual([{ outcome: "failure", errorCode: code, targetId: target.id, details: {} }]);
    expect(diagnostics).toStrictEqual([]);
  },
);

it("records a failed create without a target or changes and retains only its email", async () => {
  const { target, request } = await createOperation();
  const error = new TenonConflictException(TENON_ERRORS.EMAIL_TAKEN);
  await expect(
    auditService.runAuditedOperation(
      runtime.db,
      request,
      {
        action: "user.create",
        targetType: "user",
        failureDetails: { email: target.email },
      } satisfies UserAuditOperationMetadata,
      async (): Promise<UserAuditedOperationResult<UserTarget>> => {
        throw error;
      },
    ),
  ).rejects.toBe(error);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { targetId: true, details: true },
      where: { requestId: request.requestId },
    }),
  ).toStrictEqual([{ targetId: null, details: { email: target.email } }]);
});

const UNAUDITED_FAILURES = [
  { name: "unexpected error", error: new Error("Unexpected database failure") },
  { name: "internal exception", error: new TenonInternalException({ message: "Invalid state" }) },
  { name: "validation exception", error: new TenonValidationException(TENON_ERRORS.BAD_REQUEST) },
  {
    name: "authentication exception",
    error: new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED),
  },
  { name: "non-error throw", error: { code: "CONFLICT" } },
  {
    name: "invalid public business data",
    // @ts-expect-error -- Untyped callers with undeclared conflict data still normalize to internal faults.
    error: new TenonConflictException(TENON_ERRORS.CONFLICT, {
      data: { userId: crypto.randomUUID() },
    }),
  },
];

it("covers all six unaudited failure categories", () => {
  expect(UNAUDITED_FAILURES).toHaveLength(6);
});

it.each(UNAUDITED_FAILURES)("rolls back without auditing a $name", async ({ error }) => {
  const { target, request, diagnostics } = await createOperation();
  await expect(
    auditService.runAuditedOperation(
      runtime.db,
      request,
      {
        action: "user.update",
        targetType: "user",
        targetId: target.id,
      } satisfies UserAuditOperationMetadata,
      async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
        await tx.update(users).set({ name: "Must roll back" }).where(eq(users.id, target.id));
        throw error;
      },
    ),
  ).rejects.toBe(error);
  expect(
    await runtime.db.query.users.findFirst({ columns: { name: true }, where: { id: target.id } }),
  ).toStrictEqual({ name: "Before" });
  expect(
    await runtime.db.query.auditLogs.findMany({ where: { requestId: request.requestId } }),
  ).toStrictEqual([]);
  expect(diagnostics).toStrictEqual([]);
});

it("rolls back a successful business change when its audit insert fails", async () => {
  const { target, request } = await createOperation();
  await runtime.pool.query(
    "alter table audit_logs add constraint audit_logs_test_reject_check check (false) not valid",
  );
  try {
    await expect(
      auditService.runAuditedOperation(
        runtime.db,
        request,
        {
          action: "user.update",
          targetType: "user",
          targetId: target.id,
        } satisfies UserAuditOperationMetadata,
        async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
          await tx.update(users).set({ name: "Must roll back" }).where(eq(users.id, target.id));
          return {
            result: { userId: target.id },
            changes: { name: { from: "Before", to: "Must roll back" } },
          };
        },
      ),
    ).rejects.toMatchObject({
      cause: { code: "23514", constraint: "audit_logs_test_reject_check" },
    });
    expect(
      await runtime.db.query.users.findFirst({ columns: { name: true }, where: { id: target.id } }),
    ).toStrictEqual({ name: "Before" });
    expect(
      await runtime.db.query.auditLogs.findMany({ where: { requestId: request.requestId } }),
    ).toStrictEqual([]);
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint audit_logs_test_reject_check");
  }
});

it("preserves the original business rejection and diagnoses a failed failure-record insert", async () => {
  const { target, request, diagnostics } = await createOperation();
  const rejected = new TenonConflictException(TENON_ERRORS.USER_STATE_CONFLICT);
  await runtime.pool.query(
    "alter table audit_logs add constraint audit_logs_test_reject_check check (false) not valid",
  );
  try {
    await expect(
      auditService.runAuditedOperation(
        runtime.db,
        request,
        {
          action: "user.disable",
          targetType: "user",
          targetId: target.id,
        } satisfies UserAuditOperationMetadata,
        async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
          await tx.update(users).set({ name: "Must roll back" }).where(eq(users.id, target.id));
          throw rejected;
        },
      ),
    ).rejects.toBe(rejected);
    expect(
      await runtime.db.query.users.findFirst({ columns: { name: true }, where: { id: target.id } }),
    ).toStrictEqual({ name: "Before" });
    expect(
      await runtime.db.query.auditLogs.findMany({ where: { requestId: request.requestId } }),
    ).toStrictEqual([]);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      message: "Failed to record audit rejection",
      action: "user.disable",
      error: { cause: { code: "23514", constraint: "audit_logs_test_reject_check" } },
    });
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint audit_logs_test_reject_check");
  }
});
