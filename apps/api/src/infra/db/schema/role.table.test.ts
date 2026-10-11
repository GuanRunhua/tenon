import { Pool } from "pg";
import { beforeAll, expect, inject, it } from "vite-plus/test";

import { createDb } from "#/infra/db/db.factory.ts";

import { roles } from "./role.table.ts";
let pool: Pool;
beforeAll(() => {
  pool = new Pool({ connectionString: inject("databaseUrl") });
  return () => pool.end();
});

it("enforces flat names, required English and explicit-only deleted reservations physically", async () => {
  const tag = crypto.randomUUID();
  const name = { en: tag, "zh-CN": "中文" + tag };
  const role = (
    await pool.query("insert into roles (key,name) values ($1,$2) returning *", [tag, name])
  ).rows[0];
  expect(role.id[14]).toBe("7");
  expect(role.name).toStrictEqual(name);
  expect(role.deleted_at).toBeNull();
  const invalidNames = [
    null,
    {},
    [],
    "Editor",
    { "zh-CN": "编辑" },
    { en: null },
    { en: 1 },
    { en: "" },
    { en: " " },
    { en: "x".repeat(65) },
    { en: "🧩".repeat(65) },
    { en: "Untrimmed " },
    { en: "Valid", "zh-CN": null },
    { en: "Valid", "zh-CN": " " },
    { en: "Valid", "zh-CN": "x".repeat(65) },
    { en: "Valid", "zh-CN": "🎯".repeat(65) },
    { en: "Valid", "zh-CN": { text: "Bad" } },
    { en: "Valid", extra: [] },
  ];
  expect(invalidNames).toHaveLength(18);
  for (const name of invalidNames) {
    await expect(
      pool.query("insert into roles(key,name) values ($1,$2::jsonb)", [
        crypto.randomUUID(),
        name === null ? null : JSON.stringify(name),
      ]),
    ).rejects.toMatchObject({ code: name === null ? "23502" : "23514" });
  }
  for (const key of ["a", "a_b", "a".repeat(65)]) {
    await expect(
      pool.query("insert into roles(key,name) values($1,$2)", [key, { en: crypto.randomUUID() }]),
    ).rejects.toMatchObject({ code: "23514", constraint: "roles_key_check" });
  }
  await pool.query("update roles set deleted_at=now() where id=$1", [role.id]);
  await expect(
    pool.query("insert into roles(key,name) values($1,$2)", [tag, { en: crypto.randomUUID() }]),
  ).rejects.toMatchObject({ code: "23505", constraint: "roles_key_key" });
  await expect(
    pool.query("insert into roles(key,name) values($1,$2)", [
      crypto.randomUUID(),
      { en: tag.toUpperCase() },
    ]),
  ).rejects.toMatchObject({ code: "23505", constraint: "roles_name_en_key" });
  await expect(
    pool.query("insert into roles(key,name) values($1,$2)", [
      crypto.randomUUID(),
      { en: crypto.randomUUID(), "zh-CN": name["zh-CN"].toUpperCase() },
    ]),
  ).rejects.toMatchObject({ code: "23505", constraint: "roles_name_zh_key" });
  // Missing Chinese does not reserve the English fallback in the Chinese index.
  const fallback = crypto.randomUUID();
  await pool.query("insert into roles(key,name) values($1,$2)", [
    crypto.randomUUID(),
    { en: fallback },
  ]);
  await pool.query("insert into roles(key,name) values($1,$2)", [
    crypto.randomUUID(),
    { en: crypto.randomUUID(), "zh-CN": fallback.toUpperCase() },
  ]);
  const columns = await pool.query(
    "select data_type from information_schema.columns where table_name='roles' and column_name in ('created_at','updated_at','deleted_at')",
  );
  expect(columns.rows).toHaveLength(3);
  expect(columns.rows.every((row) => row.data_type === "timestamp with time zone")).toBe(true);
});
it("stamps updated_at with database time unless the update sets it", () => {
  const db = createDb(pool);
  expect(db.update(roles).set({ key: "editor" }).toSQL().sql).toBe(
    'update "roles" set "key" = $1, "updated_at" = now()',
  );
  expect(
    db
      .update(roles)
      .set({ key: "editor", updatedAt: new Date(0) })
      .toSQL().sql,
  ).toBe('update "roles" set "key" = $1, "updated_at" = $2');
});
it("enforces membership and permission primary keys, foreign keys and cascades", async () => {
  const tag = crypto.randomUUID();
  const role = (
    await pool.query(
      "insert into roles (key,name) values ($1,jsonb_build_object('en',$1::text)) returning id",
      [tag],
    )
  ).rows[0];
  const user = (
    await pool.query("insert into users (name,email) values ('Physical',$1) returning id", [
      `${tag}@example.test`,
    ])
  ).rows[0];
  await pool.query("insert into user_roles (user_id,role_id) values ($1,$2)", [user.id, role.id]);
  await expect(
    pool.query("insert into user_roles (user_id,role_id) values ($1,$2)", [user.id, role.id]),
  ).rejects.toMatchObject({ code: "23505" });
  await expect(
    pool.query("insert into user_roles (user_id,role_id) values ($1,$2)", [
      crypto.randomUUID(),
      role.id,
    ]),
  ).rejects.toMatchObject({ code: "23503", constraint: "user_roles_user_id_fkey" });
  await expect(
    pool.query("insert into user_roles (user_id,role_id) values ($1,$2)", [
      user.id,
      crypto.randomUUID(),
    ]),
  ).rejects.toMatchObject({ code: "23503", constraint: "user_roles_role_id_fkey" });
  await pool.query("insert into role_permissions (role_id,permission) values ($1,'user.read')", [
    role.id,
  ]);
  await expect(
    pool.query("insert into role_permissions (role_id,permission) values ($1,'user.read')", [
      role.id,
    ]),
  ).rejects.toMatchObject({ code: "23505" });
  await expect(
    pool.query("insert into role_permissions (role_id,permission) values ($1,'INVALID')", [
      role.id,
    ]),
  ).rejects.toMatchObject({ code: "23514", constraint: "role_permissions_permission_check" });
  await pool.query("delete from roles where id=$1", [role.id]);
  expect(
    (await pool.query("select * from user_roles where user_id=$1", [user.id])).rows,
  ).toStrictEqual([]);
  expect(
    (await pool.query("select * from role_permissions where role_id=$1", [role.id])).rows,
  ).toStrictEqual([]);
  const nextRole = (
    await pool.query(
      "insert into roles (key,name) values ($1,jsonb_build_object('en',$1::text)) returning id",
      [crypto.randomUUID()],
    )
  ).rows[0];
  await pool.query("insert into user_roles (user_id,role_id) values ($1,$2)", [
    user.id,
    nextRole.id,
  ]);
  await pool.query("delete from users where id=$1", [user.id]);
  expect(
    (await pool.query("select * from user_roles where role_id=$1", [nextRole.id])).rows,
  ).toStrictEqual([]);
});
