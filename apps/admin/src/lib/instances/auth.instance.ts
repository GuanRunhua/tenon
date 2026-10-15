import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [
    twoFactorClient(),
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
