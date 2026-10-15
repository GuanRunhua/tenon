import { passkeyClient } from "@better-auth/passkey/client";
import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { fetchAuth } from "#/lib/utils/auth-exception.util.ts";

export const authClient = createAuthClient({
  basePath: "/api/auth",
  // The passkey client requests its WebAuthn options without per-call options; they still pass
  // the transport boundary that every other call receives through AUTH_FETCH_OPTIONS.
  fetchOptions: { customFetchImpl: fetchAuth },
  plugins: [
    twoFactorClient(),
    passkeyClient(),
    inferAdditionalFields({
      user: {
        role: { type: "string", required: false, input: false },
        banned: { type: "boolean", required: false, input: false, defaultValue: false },
        banReason: { type: "string", required: false, input: false },
        banExpires: { type: "date", required: false, input: false },
        isSuperAdmin: { type: "boolean", required: true, defaultValue: false, input: false },
        isPasswordSetupRequired: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
        disabledAt: { type: "date", required: false, input: false },
        deletedAt: { type: "date", required: false, input: false },
        lastSignInAt: { type: "date", required: false, input: false },
      },
      session: {
        impersonatedBy: { type: "string", required: false, input: false },
      },
    }),
  ],
});
