import { z } from "zod";

import { TENON_ERRORS } from "#/constants/tenon-errors.constants.ts";

// Reject mismatched identities and undeclared data at both server and browser boundaries.
export const publicErrorSchema = z
  .strictObject({
    code: z.literal(Object.values(TENON_ERRORS).map((definition) => definition.code)),
    codeNumber: z.int(),
    kind: z.literal(Object.values(TENON_ERRORS).map((definition) => definition.kind)),
    message: z.string(),
    requestId: z.string().min(1).optional(),
    data: z.json().optional(),
  })
  .superRefine((value, context) => {
    const definition = TENON_ERRORS[value.code];
    for (const key of ["codeNumber", "kind", "message"] as const) {
      if (value[key] !== definition[key]) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: "Error identity does not match the registry",
        });
      }
    }
    if (value.data !== undefined) {
      const result = ("data" in definition ? definition.data : z.undefined()).safeParse(value.data);
      if (!result.success) {
        context.addIssue({ code: "custom", path: ["data"], message: "Invalid public error data" });
      }
    }
  });

export type PublicError = z.infer<typeof publicErrorSchema>;
