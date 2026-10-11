import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { beforeAll, expect, inject, it } from "vite-plus/test";

import { createDb } from "#/infra/db/db.factory.ts";
import { roles } from "#/infra/db/schema/role.table.ts";
import { TENON_ERRORS, TenonConflictException, toPublicError } from "@tenon/exceptions";

import { assertRoleUnique } from "./role-conflict.service.ts";

let pool: Pool;
let db: ReturnType<typeof createDb>;
beforeAll(() => {
  pool = new Pool({ connectionString: inject("databaseUrl") });
  db = createDb(pool);
  return () => pool.end();
});

it("retains observed role conflicts when their winner changes before the post-rollback query", async () => {
  const constraints = ["roles_key_key", "roles_name_en_key", "roles_name_zh_key"] as const;
  expect(constraints).toHaveLength(3);
  for (const constraint of constraints) {
    const key = crypto.randomUUID();
    const nameEn = crypto.randomUUID();
    const nameZh = crypto.randomUUID();
    const [winner] = await db
      .insert(roles)
      .values({ key, name: { en: nameEn, "zh-CN": nameZh } })
      .returning();
    if (!winner) {
      throw new Error("Missing conflict fixture");
    }
    const input = {
      key: constraint === "roles_key_key" ? key : crypto.randomUUID(),
      name: {
        en: constraint === "roles_name_en_key" ? nameEn.toUpperCase() : crypto.randomUUID(),
        "zh-CN": constraint === "roles_name_zh_key" ? nameZh.toUpperCase() : crypto.randomUUID(),
      },
    };
    const cause = await db
      .insert(roles)
      .values(input)
      .then(
        () => undefined,
        (error: unknown) => error,
      );
    expect(cause).toMatchObject({ cause: { code: "23505", constraint } });
    await db.update(roles).set({ deletedAt: new Date() }).where(eq(roles.id, winner.id));
    const precise = await assertRoleUnique(db, input, undefined, { cause }).then(
      () => undefined,
      (error: unknown) => error,
    );
    const locale = constraint === "roles_name_en_key" ? "en" : "zh-CN";
    expect(precise).toMatchObject({
      code:
        constraint === "roles_key_key"
          ? TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.code
          : TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.code,
      data: { roleId: winner.id, ...(constraint === "roles_key_key" ? {} : { locale }) },
    });
    if (!(precise instanceof TenonConflictException)) {
      throw new Error("Expected a precise role conflict");
    }
    if (constraint === "roles_key_key") {
      // Keys cannot be renamed by the API; removing this fixture covers an absent key winner.
      await db.delete(roles).where(eq(roles.id, winner.id));
    } else {
      await db
        .update(roles)
        .set({ name: { en: crypto.randomUUID(), "zh-CN": crypto.randomUUID() } })
        .where(eq(roles.id, winner.id));
    }
    const fallback = await assertRoleUnique(db, input, undefined, { cause }).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(fallback).toBeInstanceOf(TenonConflictException);
    if (!(fallback instanceof TenonConflictException)) {
      throw new Error("Expected an observed role conflict");
    }
    expect(fallback.cause).toBe(cause);
    expect(precise.cause).toBe(cause);
    const definition =
      constraint === "roles_key_key" ? TENON_ERRORS.ROLE_KEY_TAKEN : TENON_ERRORS.ROLE_NAME_TAKEN;
    expect(toPublicError(fallback, "observed-conflict")).toStrictEqual({
      code: definition.code,
      codeNumber: definition.codeNumber,
      kind: "conflict",
      message: definition.message,
      requestId: "observed-conflict",
      ...(constraint === "roles_key_key" ? {} : { data: { locale } }),
    });
  }
});

it("does not reinterpret unknown errors or unrelated unique constraints as role conflicts", async () => {
  const key = crypto.randomUUID();
  const [winner] = await db
    .insert(roles)
    .values({ key, name: { en: key } })
    .returning();
  if (!winner) {
    throw new Error("Missing unrelated constraint fixture");
  }
  const cause = await db
    .insert(roles)
    .values({ id: winner.id, key: crypto.randomUUID(), name: { en: crypto.randomUUID() } })
    .then(
      () => undefined,
      (error: unknown) => error,
    );
  expect(cause).toMatchObject({ cause: { code: "23505", constraint: "roles_pkey" } });
  const errors = [
    new Error("Unrelated store failure"),
    null,
    undefined,
    "Unrelated failure",
    cause,
  ];
  expect(errors).toHaveLength(5);
  for (const error of errors) {
    await expect(
      assertRoleUnique(db, { name: { en: crypto.randomUUID() } }, undefined, { cause: error }),
    ).rejects.toBe(error);
  }
});
