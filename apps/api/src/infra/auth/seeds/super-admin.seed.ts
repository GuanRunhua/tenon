import { APIError } from "better-auth";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import type { Db } from "#/infra/db/db.factory.ts";
import { passwordSchema } from "@tenon/contracts";

export type SeedSuperAdminInput = { email: string; password: string; name: string };

export type SeedSuperAdminRefusal = "SUPER_ADMIN_EXISTS" | "EMAIL_TAKEN" | "PASSWORD_POLICY";

export type SeedSuperAdminResult =
  | { status: "created"; userId: string }
  | { status: "refused"; reason: SeedSuperAdminRefusal };

// Creates the first super administrator pending first-password setup, so the seeded password only
// opens that setup. A refusal changes nothing; there is no break-glass path for an existing one.
// ponytail: two concurrent seeds with different emails can both pass the existence check and
// create two super administrators. Hold a PostgreSQL advisory lock across the check and the
// insert if that ever matters.
export async function seedSuperAdmin(
  db: Db,
  auth: Auth,
  input: SeedSuperAdminInput,
): Promise<SeedSuperAdminResult> {
  const existing = await db.query.users.findFirst({
    columns: { id: true },
    where: { isSuperAdmin: true },
  });
  if (existing) {
    return { status: "refused", reason: "SUPER_ADMIN_EXISTS" };
  }
  // Better Auth's createUser enforces only the maximum length.
  if (!passwordSchema.safeParse(input.password).success) {
    return { status: "refused", reason: "PASSWORD_POLICY" };
  }
  try {
    const { user } = await auth.api.createUser({
      body: {
        email: input.email,
        password: input.password,
        name: input.name,
        data: { isSuperAdmin: true, isPasswordSetupRequired: true },
      },
    });
    return { status: "created", userId: user.id };
  } catch (error) {
    if (error instanceof APIError && error.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
      return { status: "refused", reason: "EMAIL_TAKEN" };
    }
    throw error;
  }
}
