import type { DbExecutor } from "#/infra/db/db.factory.ts";

// Known native failures include disabled/deleted accounts; attempted email stays request-local.
export async function findAuthUserIdByEmail(db: DbExecutor, email: string) {
  const user = await db.query.users.findFirst({
    columns: { id: true },
    where: { email: email.trim().toLowerCase() },
  });
  return user?.id ?? null;
}
