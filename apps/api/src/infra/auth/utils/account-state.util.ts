import type { users } from "#/infra/db/schema/auth.table.ts";
import { USER_STATUS } from "@tenon/contracts/schemas";
import type { UserStatus } from "@tenon/contracts/schemas";

type User = typeof users.$inferSelect;

// Better Auth types nullable additional fields as optional, so both its session user and a
// database row fit.
type AccountStateFields = Pick<User, "isPasswordSetupRequired"> &
  Partial<Pick<User, "disabledAt" | "deletedAt">>;

export type AccountState = UserStatus;

// The single source for sign-in and per-request enforcement. Soft deletion is checked first so
// a deleted account never reveals that it is also disabled.
export function getAccountState(account: AccountStateFields): AccountState {
  if (account.deletedAt) {
    return USER_STATUS.DELETED;
  }
  if (account.disabledAt) {
    return USER_STATUS.DISABLED;
  }
  if (account.isPasswordSetupRequired) {
    return USER_STATUS.PASSWORD_SETUP_REQUIRED;
  }
  return USER_STATUS.ACTIVE;
}
