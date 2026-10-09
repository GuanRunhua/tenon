import { z } from "zod";

import { VALIDATION_RULES } from "#/constants/validation-rules.constants.ts";

const pathSchema = z.array(z.union([z.string(), z.int().nonnegative()]));

export const validationIssueSchema = z.discriminatedUnion("code", [
  z.strictObject({
    path: pathSchema,
    code: z.literal(VALIDATION_RULES.MIN_LENGTH.code),
    params: VALIDATION_RULES.MIN_LENGTH.params,
  }),
  z.strictObject({
    path: pathSchema,
    code: z.literal(VALIDATION_RULES.MAX_LENGTH.code),
    params: VALIDATION_RULES.MAX_LENGTH.params,
  }),
  z.strictObject({
    path: pathSchema,
    code: z.literal(VALIDATION_RULES.MIN_VALUE.code),
    params: VALIDATION_RULES.MIN_VALUE.params,
  }),
  z.strictObject({
    path: pathSchema,
    code: z.literal(VALIDATION_RULES.MAX_VALUE.code),
    params: VALIDATION_RULES.MAX_VALUE.params,
  }),
  z.strictObject({ path: pathSchema, code: z.literal(VALIDATION_RULES.INVALID_TYPE.code) }),
  z.strictObject({
    path: pathSchema,
    code: z.literal(VALIDATION_RULES.INVALID_FORMAT.code),
    params: VALIDATION_RULES.INVALID_FORMAT.params,
  }),
  z.strictObject({ path: pathSchema, code: z.literal(VALIDATION_RULES.INVALID_VALUE.code) }),
  z.strictObject({ path: pathSchema, code: z.literal(VALIDATION_RULES.PASSWORD_MISMATCH.code) }),
  z.strictObject({
    path: pathSchema,
    code: z.literal(VALIDATION_RULES.PERMISSION_READ_REQUIRED.code),
    params: VALIDATION_RULES.PERMISSION_READ_REQUIRED.params,
  }),
]);

export type ValidationIssue = z.infer<typeof validationIssueSchema>;
