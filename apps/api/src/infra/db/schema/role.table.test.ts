import { Pool } from "pg";
import { beforeAll, expect, inject, it } from "vite-plus/test";
let pool: Pool;
beforeAll(() => {
  pool = new Pool({ connectionString: inject("databaseUrl") });
  return () => pool.end();
});

it("enforces role defaults, checks, deleted-name reservations and expression uniqueness physically", async () => {
  const tag = crypto.randomUUID();
  const result = await pool.query("insert into roles (key, name_en) values ($1, $2) returning *", [
    tag,
    tag,
  ]);
  const role = result.rows[0];
  expect(role.id[14]).toBe("7");
  expect(role.name_zh).toBeNull();
  expect(role.deleted_at).toBeNull();
  const checks = [
    ["a", "Valid", null, "roles_key_check"],
    ["a_b", "Valid", null, "roles_key_check"],
    ["a".repeat(65), "Valid", null, "roles_key_check"],
    [crypto.randomUUID(), " ", null, "roles_name_en_check"],
    [crypto.randomUUID(), "x".repeat(65), null, "roles_name_en_check"],
    [crypto.randomUUID(), "Untrimmed ", null, "roles_name_en_check"],
    [crypto.randomUUID(), "Valid", " ", "roles_name_zh_check"],
  ] as const;
  expect(checks).toHaveLength(7);
  for (const [key, nameEn, nameZh, constraint] of checks) {
    await expect(
      pool.query("insert into roles (key,name_en,name_zh) values ($1,$2,$3)", [
        key,
        nameEn,
        nameZh,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint });
  }
  await pool.query("update roles set deleted_at=now() where id=$1", [role.id]);
  await expect(
    pool.query("insert into roles (key,name_en) values ($1,$2)", [tag, crypto.randomUUID()]),
  ).rejects.toMatchObject({ code: "23505", constraint: "roles_key_key" });
  await expect(
    pool.query("insert into roles (key,name_en) values ($1,$2)", [
      crypto.randomUUID(),
      tag.toUpperCase(),
    ]),
  ).rejects.toMatchObject({ code: "23505", constraint: "roles_name_en_key" });
  await expect(
    pool.query("insert into roles (key,name_en,name_zh) values ($1,$2,$3)", [
      crypto.randomUUID(),
      crypto.randomUUID(),
      tag.toUpperCase(),
    ]),
  ).rejects.toMatchObject({ code: "23505", constraint: "roles_name_zh_key" });
  const columns = await pool.query(
    "select data_type from information_schema.columns where table_name='roles' and column_name in ('created_at','updated_at','deleted_at')",
  );
  expect(columns.rows).toHaveLength(3);
  expect(columns.rows.every((row) => row.data_type === "timestamp with time zone")).toBe(true);
});
it("enforces membership and permission primary keys, foreign keys and cascades", async () => {
  const tag = crypto.randomUUID();
  const role = (
    await pool.query("insert into roles (key,name_en) values ($1,$1) returning id", [tag])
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
    await pool.query("insert into roles (key,name_en) values ($1,$1) returning id", [
      crypto.randomUUID(),
    ])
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
