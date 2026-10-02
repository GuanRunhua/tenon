import { ORPCError } from "@orpc/server";

import type { DbExecutor } from "#infra/db/create-db.ts";
import type { Actor } from "#infra/orpc/request-context.ts";

export async function getCurrentAccount(db: DbExecutor, actor: Actor | null) {
  if (!actor) {
    throw new ORPCError("UNAUTHORIZED");
  }
  const account = await db.query.users.findFirst({
    columns: { id: true, email: true, name: true },
    where: { id: actor.id },
  });
  if (!account) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return account;
}
