import { and, eq, ne, or, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { roles } from "#/infra/db/schema/role.table.ts";
import type { LocalizedText } from "@tenon/contracts";
import { TENON_ERRORS, TenonConflictException } from "@tenon/exceptions";
// Only the three role uniqueness constraints represent a declared business conflict.
function findRoleUniqueConstraint(error: unknown) {
  for (let depth = 0; depth < 5 && error instanceof Error; depth++) {
    if (
      "code" in error &&
      error.code === "23505" &&
      "constraint" in error &&
      typeof error.constraint === "string" &&
      ["roles_key_key", "roles_name_en_key", "roles_name_zh_key"].includes(error.constraint)
    ) {
      return error.constraint;
    }
    error = error.cause;
  }
  return undefined;
}
// PostgreSQL chooses precise collisions; an observed uniqueness failure survives a winner changing later.
export async function assertRoleUnique(
  db: DbExecutor,
  input: { key?: string; name: LocalizedText },
  excludingRoleId?: string,
  options?: { cause: unknown },
) {
  const cause = options?.cause;
  const constraint = findRoleUniqueConstraint(cause);
  if (options && !constraint) {
    throw cause;
  }
  const keyMatches = input.key === undefined ? sql<boolean>`false` : eq(roles.key, input.key);
  const enMatches = sql<boolean>`lower(${roles.name}->>'en') = lower(${input.name.en})`;
  const zhMatches =
    input.name["zh-CN"] === undefined
      ? sql<boolean>`false`
      : sql<boolean>`lower(${roles.name}->>'zh-CN') = lower(${input.name["zh-CN"]})`;
  const collisions = await db
    .select({ id: roles.id, deletedAt: roles.deletedAt, keyMatches, enMatches, zhMatches })
    .from(roles)
    .where(
      and(
        excludingRoleId ? ne(roles.id, excludingRoleId) : undefined,
        or(keyMatches, enMatches, zhMatches),
      ),
    );
  const key = collisions.find((row) => row.keyMatches);
  if (key) {
    if (key.deletedAt) {
      throw new TenonConflictException(TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE, {
        cause,
        data: { roleId: key.id },
      });
    }
    throw new TenonConflictException(TENON_ERRORS.ROLE_KEY_TAKEN, { cause });
  }
  for (const locale of ["en", "zh-CN"] as const) {
    const collision = collisions.find((row) => (locale === "en" ? row.enMatches : row.zhMatches));
    if (collision) {
      if (collision.deletedAt) {
        throw new TenonConflictException(TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE, {
          cause,
          data: { roleId: collision.id, locale },
        });
      }
      throw new TenonConflictException(TENON_ERRORS.ROLE_NAME_TAKEN, { cause, data: { locale } });
    }
  }
  if (constraint === "roles_key_key") {
    throw new TenonConflictException(TENON_ERRORS.ROLE_KEY_TAKEN, { cause });
  }
  if (constraint) {
    throw new TenonConflictException(TENON_ERRORS.ROLE_NAME_TAKEN, {
      cause,
      data: { locale: constraint === "roles_name_en_key" ? "en" : "zh-CN" },
    });
  }
}
