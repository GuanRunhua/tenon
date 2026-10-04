import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { access } from "#/permissions/utils/access.util.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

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
import { updatePreferencesInputSchema } from "./schemas/update-preferences.schema.ts";

export const accountContract = {
  me: base.meta(access("signed-in")).input(accountMeInputSchema).output(accountMeOutputSchema),
  updateLocale: base
    .meta(access("authenticated"))
    .input(updateLocaleInputSchema)
    .output(accountMeOutputSchema),
  updatePreferences: base
    .meta(access("authenticated"))
    .input(updatePreferencesInputSchema)
    .output(accountMeOutputSchema),
  completePasswordSetup: base
    .meta(access("signed-in"))
    .errors({
      [TENON_ERRORS.PASSWORD_REUSED.code]: {
        message: TENON_ERRORS.PASSWORD_REUSED.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED.code]: {
        message: TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(completePasswordSetupInputSchema)
    .output(completePasswordSetupOutputSchema),
  signInOptions: base
    .meta(access("public"))
    .input(signInOptionsInputSchema)
    .output(signInOptionsOutputSchema),
};
