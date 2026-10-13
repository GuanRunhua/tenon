import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { beforeAll, expect, inject, it } from "vite-plus/test";

import { createDb } from "#/infra/db/db.factory.ts";

import { roles } from "./role.table.ts";
let pool: Pool;
beforeAll(() => {
  pool = new Pool({ connectionString: inject("databaseUrl") });
  return () => pool.end();
});

it("validates every translation against configured inclusive character bounds", async () => {
  const db = createDb(pool);
  const cases = [
    { translations: { en: "ab", "zh-CN": "中译" }, min: 2, max: 4, valid: true },
    { translations: { en: "abcd", "zh-CN": "四个汉字" }, min: 2, max: 4, valid: true },
    { translations: { en: "a" }, min: 2, max: 4, valid: false },
    { translations: { en: "abcde" }, min: 2, max: 4, valid: false },
    { translations: { en: "abc", "zh-CN": "中" }, min: 2, max: 4, valid: false },
    { translations: { en: "abc", "zh-CN": "五个字中文" }, min: 2, max: 4, valid: false },
    { translations: { en: "🧩🎯" }, min: 2, max: 4, valid: true },
    { translations: { en: "🧩🎯🧩🎯" }, min: 2, max: 4, valid: true },
    { translations: { en: "🧩" }, min: 2, max: 4, valid: false },
    { translations: { en: "🧩🎯🧩🎯🧩" }, min: 2, max: 4, valid: false },
    { translations: { en: "x" }, min: 1, max: 1, valid: true },
    { translations: { en: "ok", fr: "oui" }, min: 2, max: 3, valid: true },
    { translations: { en: "x".repeat(128) }, min: 1, max: 128, valid: true },
  ];
  expect(cases).toHaveLength(13);
  for (const { translations, min, max, valid } of cases) {
    const result = await db.execute(sql`
      select localized_text_is_valid(${JSON.stringify(translations)}::jsonb, ${min}, ${max}) as valid
    `);
    expect(result.rows[0]?.valid).toBe(valid);
  }
});

it("returns false for NULL, malformed maps and invalid or NULL bounds", async () => {
  const db = createDb(pool);
  const invalidBounds = [
    { min: 0, max: 64 },
    { min: -1, max: 64 },
    { min: 2, max: 1 },
    { min: 1, max: 0 },
    { min: null, max: 64 },
    { min: 1, max: null },
    { min: null, max: null },
  ];
  expect(invalidBounds).toHaveLength(7);
  for (const { min, max } of invalidBounds) {
    const result = await db.execute(sql`
      select localized_text_is_valid('{"en":"Valid"}'::jsonb, ${min}::integer, ${max}::integer) as valid
    `);
    expect(result.rows[0]?.valid).toBe(false);
  }
  const invalidMaps = [
    null,
    {},
    [],
    "Editor",
    true,
    1,
    { "zh-CN": "编辑" },
    { en: null },
    { en: "" },
    { en: " Valid" },
    { en: "Valid", "zh-CN": null },
    { en: "Valid", "zh-CN": { text: "Bad" } },
    { en: "Valid", extra: [] },
  ];
  expect(invalidMaps).toHaveLength(13);
  for (const translations of invalidMaps) {
    const result = await db.execute(sql`
      select localized_text_is_valid(${JSON.stringify(translations)}::jsonb, 1, 64) as valid
    `);
    expect(result.rows[0]?.valid).toBe(false);
  }
  const result = await db.execute(sql`select localized_text_is_valid(NULL, 1, 64) as valid`);
  expect(result.rows[0]?.valid).toBe(false);
});

it("shares the installed validator between field CHECKs with distinct limits", async () => {
  const client = await pool.connect();
  try {
    await client.query(`
      create temporary table localized_text_fields (
        title jsonb not null check (localized_text_is_valid(title, 2, 4)),
        description jsonb check (description is null or localized_text_is_valid(description, 1, 8))
      )
    `);
    await client.query("insert into localized_text_fields values ($1, $2)", [
      { en: "ab" },
      { en: "abcdefgh" },
    ]);
    await client.query("insert into localized_text_fields values ($1, NULL)", [{ en: "abcd" }]);
    const invalidFields = [
      { title: { en: "a" }, description: { en: "Valid" } },
      { title: { en: "abcde" }, description: { en: "Valid" } },
      { title: { en: "ab" }, description: { en: "abcdefghi" } },
      { title: { en: "ab" }, description: { en: "" } },
      { title: { en: "ab" }, description: { en: "Valid", "zh-CN": null } },
    ];
    expect(invalidFields).toHaveLength(5);
    for (const { title, description } of invalidFields) {
      await expect(
        client.query("insert into localized_text_fields values ($1, $2)", [title, description]),
      ).rejects.toMatchObject({ code: "23514" });
    }
    expect(
      (await client.query("select * from localized_text_fields order by title->>'en'")).rows,
    ).toStrictEqual([
      { title: { en: "ab" }, description: { en: "abcdefgh" } },
      { title: { en: "abcd" }, description: null },
    ]);
  } finally {
    try {
      await client.query("drop table if exists localized_text_fields");
    } finally {
      client.release();
    }
  }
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
