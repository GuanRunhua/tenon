import { base } from "../../errors/common.ts";
import { access } from "../../permissions/access.ts";
import { accountMeInputSchema, accountMeOutputSchema } from "./schemas/account-me.schema.ts";

export const accountContract = {
  me: base.meta(access("authenticated")).input(accountMeInputSchema).output(accountMeOutputSchema),
};
