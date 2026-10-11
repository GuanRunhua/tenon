import { z } from "zod";

import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";

export const accessPolicySchema = z.union([
  z.strictObject({ public: z.literal(true) }),
  z.strictObject({
    public: z.literal(false).optional(),
    authorization: z.enum([...PERMISSIONS, ...Object.values(AUTHORIZATION)]),
    allowPendingPasswordSetup: z.boolean().optional(),
  }),
]);
