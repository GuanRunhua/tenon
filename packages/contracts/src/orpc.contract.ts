import { accountContract } from "./modules/account/account.contract.ts";

// The oRPC contract for every module: the API implements it and the Admin client is typed by it.
export const orpcContract = {
  account: accountContract,
};
