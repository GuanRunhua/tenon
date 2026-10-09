import { z } from "zod";

// Rule parameters describe the actual constraint and never contain submitted values or messages.
export const VALIDATION_RULES = {
  MIN_LENGTH: { code: "MIN_LENGTH", params: z.strictObject({ min: z.int().nonnegative() }) },
  MAX_LENGTH: { code: "MAX_LENGTH", params: z.strictObject({ max: z.int().nonnegative() }) },
  MIN_VALUE: {
    code: "MIN_VALUE",
    params: z.strictObject({ min: z.number(), inclusive: z.boolean() }),
  },
  MAX_VALUE: {
    code: "MAX_VALUE",
    params: z.strictObject({ max: z.number(), inclusive: z.boolean() }),
  },
  INVALID_TYPE: { code: "INVALID_TYPE" },
  INVALID_FORMAT: { code: "INVALID_FORMAT", params: z.strictObject({ format: z.string().min(1) }) },
  INVALID_VALUE: { code: "INVALID_VALUE" },
  PERMISSION_READ_REQUIRED: {
    code: "PERMISSION_READ_REQUIRED",
    params: z.strictObject({ permission: z.string().regex(/^[a-z][a-zA-Z]*\.read$/) }),
  },
  PASSWORD_MISMATCH: { code: "PASSWORD_MISMATCH" },
} as const;

export type ValidationRuleCode = (typeof VALIDATION_RULES)[keyof typeof VALIDATION_RULES]["code"];
