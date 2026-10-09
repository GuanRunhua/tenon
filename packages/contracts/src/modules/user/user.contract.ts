import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { access } from "#/permissions/utils/access.util.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { userSearchConfig } from "./factories/user-search.factory.ts";
import { createUserInputSchema } from "./schemas/create-user.schema.ts";
import { resetUserPasswordInputSchema } from "./schemas/reset-user-password.schema.ts";
import { setUserRolesInputSchema } from "./schemas/set-user-roles.schema.ts";
import { updateUserInputSchema } from "./schemas/update-user.schema.ts";
import { userTargetSchema } from "./schemas/user-target.schema.ts";

const USER_TARGET_ERRORS = {
  [TENON_ERRORS.USER_PROTECTED.code]: {
    message: TENON_ERRORS.USER_PROTECTED.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.USER_STATE_CONFLICT.code]: {
    message: TENON_ERRORS.USER_STATE_CONFLICT.message,
    data: rpcErrorDataSchema,
  },
};

export const userContract = {
  list: base
    .meta(access("user.read"))
    .input(userSearchConfig.input)
    .output(userSearchConfig.output),
  create: base
    .meta(access("user.create"))
    .errors({
      [TENON_ERRORS.EMAIL_TAKEN.code]: {
        message: TENON_ERRORS.EMAIL_TAKEN.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code]: {
        message: TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.code]: {
        message: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(createUserInputSchema)
    .output(userTargetSchema),
  update: base
    .meta(access("user.update"))
    .errors(USER_TARGET_ERRORS)
    .input(updateUserInputSchema)
    .output(userTargetSchema),
  disable: base
    .meta(access("user.disable"))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
  enable: base
    .meta(access("user.disable"))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
  delete: base
    .meta(access("user.delete"))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
  restore: base
    .meta(access("user.delete"))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
  resetPassword: base
    .meta(access("user.resetPassword"))
    .errors({
      ...USER_TARGET_ERRORS,
      [TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.code]: {
        message: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(resetUserPasswordInputSchema)
    .output(userTargetSchema),
  setRoles: base
    .meta(access("super-admin"))
    .errors({
      ...USER_TARGET_ERRORS,
      [TENON_ERRORS.ROLE_STATE_CONFLICT.code]: {
        message: TENON_ERRORS.ROLE_STATE_CONFLICT.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(setUserRolesInputSchema)
    .output(userTargetSchema),
  sendSetupEmail: base
    .meta(access("user.create"))
    .errors({
      ...USER_TARGET_ERRORS,
      [TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.code]: {
        message: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(userTargetSchema)
    .output(userTargetSchema),
};
