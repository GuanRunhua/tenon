import { access } from "#/common/utils/access.util.ts";
import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { ACCOUNT_POLICIES } from "./constants/account-policies.constants.ts";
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
  me: base
    .meta(access(ACCOUNT_POLICIES.me))
    .input(accountMeInputSchema)
    .output(accountMeOutputSchema),
  updateLocale: base
    .meta(access(ACCOUNT_POLICIES.updateLocale))
    .input(updateLocaleInputSchema)
    .output(accountMeOutputSchema),
  updatePreferences: base
    .meta(access(ACCOUNT_POLICIES.updatePreferences))
    .input(updatePreferencesInputSchema)
    .output(accountMeOutputSchema),
  completePasswordSetup: base
    .meta(access(ACCOUNT_POLICIES.completePasswordSetup))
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
    .meta(access(ACCOUNT_POLICIES.signInOptions))
    .input(signInOptionsInputSchema)
    .output(signInOptionsOutputSchema),
};
