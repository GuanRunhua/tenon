import { z } from "zod";

import { validationIssueSchema } from "#/schemas/validation-issue.schema.ts";

// Codes identify behavior; numbers are stable references grouped by domain, independent of transport.
export const TENON_ERRORS = {
  UNAUTHORIZED: {
    code: "UNAUTHORIZED",
    codeNumber: 10001,
    kind: "unauthorized",
    message: "Authentication required.",
  },
  FORBIDDEN: { code: "FORBIDDEN", codeNumber: 10002, kind: "forbidden", message: "Access denied." },
  NOT_FOUND: {
    code: "NOT_FOUND",
    codeNumber: 10003,
    kind: "not_found",
    message: "Resource not found.",
  },
  CONFLICT: {
    code: "CONFLICT",
    codeNumber: 10004,
    kind: "conflict",
    message: "The resource conflicts with an existing record.",
  },
  BAD_REQUEST: {
    code: "BAD_REQUEST",
    codeNumber: 10005,
    kind: "validation",
    message: "Invalid request.",
    data: z.strictObject({ issues: z.array(validationIssueSchema) }),
  },
  METHOD_NOT_ALLOWED: {
    code: "METHOD_NOT_ALLOWED",
    codeNumber: 10006,
    kind: "validation",
    message: "Method not allowed.",
  },
  INTERNAL_SERVER_ERROR: {
    code: "INTERNAL_SERVER_ERROR",
    codeNumber: 10007,
    kind: "internal",
    message: "Internal server error.",
  },
  ACCOUNT_DISABLED: {
    code: "ACCOUNT_DISABLED",
    codeNumber: 11001,
    kind: "forbidden",
    message: "This account is disabled.",
  },
  PASSWORD_SETUP_REQUIRED: {
    code: "PASSWORD_SETUP_REQUIRED",
    codeNumber: 11002,
    kind: "forbidden",
    message: "Password setup is required.",
  },
  INVALID_EMAIL_OR_PASSWORD: {
    code: "INVALID_EMAIL_OR_PASSWORD",
    codeNumber: 12001,
    kind: "unauthorized",
    message: "Invalid email or password.",
  },
  INVALID_TOKEN: {
    code: "INVALID_TOKEN",
    codeNumber: 12002,
    kind: "business",
    message: "The token is invalid or expired.",
  },
  RESET_PASSWORD_DISABLED: {
    code: "RESET_PASSWORD_DISABLED",
    codeNumber: 12003,
    kind: "business",
    message: "Password reset is unavailable.",
  },
  TOO_MANY_REQUESTS: {
    code: "TOO_MANY_REQUESTS",
    codeNumber: 12004,
    kind: "rate_limited",
    message: "Too many requests. Please try again later.",
    data: z.strictObject({ retryAfterSeconds: z.int().positive() }),
  },
  INVALID_PASSWORD: {
    code: "INVALID_PASSWORD",
    codeNumber: 12005,
    kind: "business",
    message: "The current password is incorrect.",
  },
  PASSWORD_REUSED: {
    code: "PASSWORD_REUSED",
    codeNumber: 20001,
    kind: "business",
    message: "The new password must differ from the current password.",
  },
  PASSWORD_SETUP_NOT_REQUIRED: {
    code: "PASSWORD_SETUP_NOT_REQUIRED",
    codeNumber: 20002,
    kind: "business",
    message: "Password setup is already complete.",
  },
  USER_PROTECTED: {
    code: "USER_PROTECTED",
    codeNumber: 21001,
    kind: "forbidden",
    message: "This user cannot be modified.",
  },
  USER_STATE_CONFLICT: {
    code: "USER_STATE_CONFLICT",
    codeNumber: 21002,
    kind: "conflict",
    message: "The user's current state does not allow this operation.",
  },
  EMAIL_TAKEN: {
    code: "EMAIL_TAKEN",
    codeNumber: 21003,
    kind: "conflict",
    message: "This email address is already in use.",
  },
  EMAIL_BELONGS_TO_DELETED_USER: {
    code: "EMAIL_BELONGS_TO_DELETED_USER",
    codeNumber: 21004,
    kind: "conflict",
    message: "This email address belongs to a deleted user.",
    data: z.strictObject({ userId: z.uuid() }),
  },
  SETUP_EMAIL_UNAVAILABLE: {
    code: "SETUP_EMAIL_UNAVAILABLE",
    codeNumber: 21005,
    kind: "conflict",
    message: "Password setup email is unavailable.",
  },
  ROLE_KEY_TAKEN: {
    code: "ROLE_KEY_TAKEN",
    codeNumber: 22001,
    kind: "conflict",
    message: "This role key is already in use.",
  },
  ROLE_KEY_BELONGS_TO_DELETED_ROLE: {
    code: "ROLE_KEY_BELONGS_TO_DELETED_ROLE",
    codeNumber: 22002,
    kind: "conflict",
    message: "This role key belongs to a deleted role.",
    data: z.strictObject({ roleId: z.uuid() }),
  },
  ROLE_NAME_TAKEN: {
    code: "ROLE_NAME_TAKEN",
    codeNumber: 22003,
    kind: "conflict",
    message: "This role name is already in use.",
    data: z.strictObject({ locale: z.enum(["en", "zh-CN"]) }),
  },
  ROLE_NAME_BELONGS_TO_DELETED_ROLE: {
    code: "ROLE_NAME_BELONGS_TO_DELETED_ROLE",
    codeNumber: 22004,
    kind: "conflict",
    message: "This role name belongs to a deleted role.",
    data: z.strictObject({ roleId: z.uuid(), locale: z.enum(["en", "zh-CN"]) }),
  },
  ROLE_STATE_CONFLICT: {
    code: "ROLE_STATE_CONFLICT",
    codeNumber: 22005,
    kind: "conflict",
    message: "The role's current state does not allow this operation.",
  },
} as const;

export type TenonErrorDefinition = (typeof TENON_ERRORS)[keyof typeof TENON_ERRORS];
export type TenonErrorCode = TenonErrorDefinition["code"];
export type TenonErrorKind = TenonErrorDefinition["kind"];
export type TenonDefinitionOfKind<Kind extends TenonErrorKind> = Extract<
  TenonErrorDefinition,
  { kind: Kind }
>;
