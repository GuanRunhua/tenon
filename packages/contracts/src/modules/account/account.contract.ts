import { base } from "#/errors/common-errors.base.ts";
import { access } from "#/permissions/utils/access.util.ts";

import { accountMeInputSchema, accountMeOutputSchema } from "./schemas/account-me.schema.ts";
import {
  completePasswordSetupInputSchema,
  completePasswordSetupOutputSchema,
} from "./schemas/complete-password-setup.schema.ts";
import {
  signInOptionsInputSchema,
  signInOptionsOutputSchema,
} from "./schemas/sign-in-options.schema.ts";
import { updateLocaleInputSchema } from "./schemas/update-locale.schema.ts";

export const accountContract = {
  me: base.meta(access("signed-in")).input(accountMeInputSchema).output(accountMeOutputSchema),
  updateLocale: base
    .meta(access("authenticated"))
    .input(updateLocaleInputSchema)
    .output(accountMeOutputSchema),
  completePasswordSetup: base
    .meta(access("signed-in"))
    .errors({ PASSWORD_REUSED: {}, PASSWORD_SETUP_NOT_REQUIRED: {} })
    .input(completePasswordSetupInputSchema)
    .output(completePasswordSetupOutputSchema),
  signInOptions: base
    .meta(access("public"))
    .input(signInOptionsInputSchema)
    .output(signInOptionsOutputSchema),
};
