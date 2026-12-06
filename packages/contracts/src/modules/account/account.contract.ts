import { access } from "#/common/utils/access.util.ts";
import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { ACCOUNT_POLICIES } from "./constants/account-policies.constants.ts";
import { accountMeInputSchema, currentAccountSchema } from "./schemas/account-me.schema.ts";
import {
  listPasskeysInputSchema,
  listPasskeysOutputSchema,
  removePasskeyInputSchema,
  removePasskeyOutputSchema,
  renamePasskeyInputSchema,
  renamePasskeyOutputSchema,
} from "./schemas/account-passkeys.schema.ts";
import {
  listSessionsInputSchema,
  listSessionsOutputSchema,
  revokeSessionInputSchema,
  revokeSessionOutputSchema,
  revokeOtherSessionsInputSchema,
  revokeOtherSessionsOutputSchema,
} from "./schemas/account-sessions.schema.ts";
import {
  completePasswordSetupInputSchema,
  completePasswordSetupOutputSchema,
} from "./schemas/complete-password-setup.schema.ts";
import {
  listSecurityActivityInputSchema,
  listSecurityActivityOutputSchema,
} from "./schemas/security-activity.schema.ts";
import {
  getSignInOptionsInputSchema,
  getSignInOptionsOutputSchema,
} from "./schemas/sign-in-options.schema.ts";
import {
  getTwoFactorStatusInputSchema,
  getTwoFactorStatusOutputSchema,
} from "./schemas/two-factor-status.schema.ts";
import { updateLocaleInputSchema } from "./schemas/update-locale.schema.ts";
import { updatePreferencesInputSchema } from "./schemas/update-preferences.schema.ts";
import { updateProfileInputSchema } from "./schemas/update-profile.schema.ts";

export const accountContract = {
  me: base
    .meta(access(ACCOUNT_POLICIES.me))
    .input(accountMeInputSchema)
    .output(currentAccountSchema),
  updateLocale: base
    .meta(access(ACCOUNT_POLICIES.updateLocale))
    .input(updateLocaleInputSchema)
    .output(currentAccountSchema),
  updatePreferences: base
    .meta(access(ACCOUNT_POLICIES.updatePreferences))
    .input(updatePreferencesInputSchema)
    .output(currentAccountSchema),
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
  getSignInOptions: base
    .meta(access(ACCOUNT_POLICIES.getSignInOptions))
    .input(getSignInOptionsInputSchema)
    .output(getSignInOptionsOutputSchema),
  getTwoFactorStatus: base
    .meta(access(ACCOUNT_POLICIES.getTwoFactorStatus))
    .input(getTwoFactorStatusInputSchema)
    .output(getTwoFactorStatusOutputSchema),
  updateProfile: base
    .meta(access(ACCOUNT_POLICIES.updateProfile))
    .input(updateProfileInputSchema)
    .output(currentAccountSchema),
  listSecurityActivity: base
    .meta(access(ACCOUNT_POLICIES.listSecurityActivity))
    .input(listSecurityActivityInputSchema)
    .output(listSecurityActivityOutputSchema),
  listSessions: base
    .meta(access(ACCOUNT_POLICIES.listSessions))
    .input(listSessionsInputSchema)
    .output(listSessionsOutputSchema),
  revokeSession: base
    .meta(access(ACCOUNT_POLICIES.revokeSession))
    .input(revokeSessionInputSchema)
    .output(revokeSessionOutputSchema),
  revokeOtherSessions: base
    .meta(access(ACCOUNT_POLICIES.revokeOtherSessions))
    .input(revokeOtherSessionsInputSchema)
    .output(revokeOtherSessionsOutputSchema),
  listPasskeys: base
    .meta(access(ACCOUNT_POLICIES.listPasskeys))
    .input(listPasskeysInputSchema)
    .output(listPasskeysOutputSchema),
  renamePasskey: base
    .meta(access(ACCOUNT_POLICIES.renamePasskey))
    .input(renamePasskeyInputSchema)
    .output(renamePasskeyOutputSchema),
  removePasskey: base
    .meta(access(ACCOUNT_POLICIES.removePasskey))
    .input(removePasskeyInputSchema)
    .output(removePasskeyOutputSchema),
};
