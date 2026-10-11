import type { z } from "zod";

import type { accessPolicySchema } from "#/policies/schemas/access-policy.schema.ts";

type ParsedAccessPolicy = z.infer<typeof accessPolicySchema>;

// Forbidden optional fields mirror strict public parsing for predeclared policy objects too.
export type AccessPolicy =
  | (Extract<ParsedAccessPolicy, { public: true }> & {
      authorization?: never;
      allowPendingPasswordSetup?: never;
    })
  | Exclude<ParsedAccessPolicy, { public: true }>;
