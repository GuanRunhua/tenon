import type { Auth } from "#/infra/auth/auth.factory.ts";
import { hashPassword, insertCredentialUser } from "#/infra/auth/utils/password.util.ts";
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
  if (!passwordSchema.safeParse(input.password).success) {
    return { status: "refused", reason: "PASSWORD_POLICY" };
  }
  // Hash before the transaction so CPU work cannot extend its lifetime.
  const passwordHash = await hashPassword(auth, input.password);
  // Better Auth stores and signs in with lowercase emails.
  const email = input.email.toLowerCase();
  // The user and its credential commit together, so a failed seed leaves nothing that blocks a retry.
  return await db.transaction(async (tx): Promise<SeedSuperAdminResult> => {
    const taken = await tx.query.users.findFirst({ columns: { id: true }, where: { email } });
    if (taken) {
      return { status: "refused", reason: "EMAIL_TAKEN" };
    }
    const user = await insertCredentialUser(tx, {
      name: input.name,
      email,
      isSuperAdmin: true,
      passwordHash,
    });
    return { status: "created", userId: user.id };
  });
}
