import { expect, it } from "vite-plus/test";

import { accountContract } from "./modules/account/account.contract.ts";
import { roleContract } from "./modules/role/role.contract.ts";
import { userContract } from "./modules/user/user.contract.ts";
import { orpcContract } from "./orpc.contract.ts";

it("composes the account, user and role modules", () => {
  expect(orpcContract).toStrictEqual({
    account: accountContract,
    user: userContract,
    role: roleContract,
  });
});
