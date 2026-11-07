import type { DbExecutor } from "#/infra/db/db.factory.ts";

export async function readEmailLocale(db: DbExecutor, userId: string) {
  const preference = await db.query.userPreferences.findFirst({
    columns: { locale: true },
    where: { userId },
  });
  return preference?.locale ?? "en";
}
