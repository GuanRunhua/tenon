import { randomBytes } from "node:crypto";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { verifications } from "#/infra/db/schema/auth.table.ts";

export async function issuePasswordLink(
  db: DbExecutor,
  input: { userId: string; expiresInSeconds: number; baseUrl: string },
) {
  const token = randomBytes(32).toString("hex");
  const url = new URL(`/api/auth/reset-password/${token}`, input.baseUrl);
  url.searchParams.set("callbackURL", "/reset-password");
  await db.insert(verifications).values({
    identifier: `reset-password:${token}`,
    value: input.userId,
    expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000),
  });
  return url.href;
}
