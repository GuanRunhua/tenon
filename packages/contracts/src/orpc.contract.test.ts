import { expect, it } from "vite-plus/test";

import { accountContract } from "./modules/account/account.contract.ts";
import { userContract } from "./modules/user/user.contract.ts";
import { orpcContract } from "./orpc.contract.ts";

it("composes the account and user modules", () => {
  expect(orpcContract).toStrictEqual({ account: accountContract, user: userContract });
});
