import { accountContract } from "./modules/account/account.contract.ts";
import { auditLogContract } from "./modules/audit-log/audit-log.contract.ts";
import { emailContract } from "./modules/email/email.contract.ts";
import { roleContract } from "./modules/role/role.contract.ts";
import { userContract } from "./modules/user/user.contract.ts";

// The oRPC contract for every module: the API implements it and the Admin client is typed by it.
export const orpcContract: {
  account: typeof accountContract;
  user: typeof userContract;
  role: typeof roleContract;
  auditLog: typeof auditLogContract;
  email: typeof emailContract;
} = {
  account: accountContract,
  user: userContract,
  role: roleContract,
  auditLog: auditLogContract,
  email: emailContract,
};
