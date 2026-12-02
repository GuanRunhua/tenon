import { access } from "#/common/utils/access.util.ts";
import { idempotency } from "#/common/utils/idempotency.util.ts";
import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { USER_POLICIES } from "./constants/user-policies.constants.ts";
import { userSearchConfig } from "./factories/user-search.factory.ts";
import { createUserInputSchema } from "./schemas/create-user.schema.ts";
import { deleteUserOutputSchema, undoDeleteUserInputSchema } from "./schemas/delete-user.schema.ts";
import {
  resetUserPasswordInputSchema,
  resetUserPasswordOutputSchema,
} from "./schemas/reset-user-password.schema.ts";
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

const EDIT_CONFLICT_ERRORS = {
  [TENON_ERRORS.EDIT_CONFLICT.code]: {
    message: TENON_ERRORS.EDIT_CONFLICT.message,
    data: rpcErrorDataSchema,
  },
};

export const userContract = {
  list: base
    .meta(access(USER_POLICIES.list))
    .input(userSearchConfig.input)
    .output(userSearchConfig.output),
  create: base
    .meta(access(USER_POLICIES.create), idempotency("required"))
    .errors({
      [TENON_ERRORS.EMAIL_TAKEN.code]: {
        message: TENON_ERRORS.EMAIL_TAKEN.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code]: {
        message: TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(createUserInputSchema)
    .output(userTargetSchema),
  update: base
    .meta(access(USER_POLICIES.update))
    .errors({ ...USER_TARGET_ERRORS, ...EDIT_CONFLICT_ERRORS })
    .input(updateUserInputSchema)
    .output(userTargetSchema),
  disable: base
    .meta(access(USER_POLICIES.disable))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
  enable: base
    .meta(access(USER_POLICIES.enable))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
  delete: base
    .meta(access(USER_POLICIES.delete))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(deleteUserOutputSchema),
  undoDelete: base
    .meta(access(USER_POLICIES.undoDelete))
    .errors({
      ...USER_TARGET_ERRORS,
      ...EDIT_CONFLICT_ERRORS,
      [TENON_ERRORS.ROLE_STATE_CONFLICT.code]: {
        message: TENON_ERRORS.ROLE_STATE_CONFLICT.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(undoDeleteUserInputSchema)
    .output(userTargetSchema),
  restore: base
    .meta(access(USER_POLICIES.restore))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
  resetPassword: base
    .meta(access(USER_POLICIES.resetPassword), idempotency("required"))
    .errors({
      ...USER_TARGET_ERRORS,
      [TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.code]: {
        message: TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.code]: {
        message: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(resetUserPasswordInputSchema)
    .output(resetUserPasswordOutputSchema),
  setRoles: base
    .meta(access(USER_POLICIES.setRoles))
    .errors({
      ...USER_TARGET_ERRORS,
      ...EDIT_CONFLICT_ERRORS,
      [TENON_ERRORS.ROLE_STATE_CONFLICT.code]: {
        message: TENON_ERRORS.ROLE_STATE_CONFLICT.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(setUserRolesInputSchema)
    .output(userTargetSchema),
  sendWelcomeEmail: base
    .meta(access(USER_POLICIES.sendWelcomeEmail), idempotency("required"))
    .errors({
      ...USER_TARGET_ERRORS,
      [TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.code]: {
        message: TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.EMAIL_DELIVERY_FAILED.code]: {
        message: TENON_ERRORS.EMAIL_DELIVERY_FAILED.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.code]: {
        message: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(userTargetSchema)
    .output(userTargetSchema),
  revokeSessions: base
    .meta(access(USER_POLICIES.revokeSessions))
    .errors(USER_TARGET_ERRORS)
    .input(userTargetSchema)
    .output(userTargetSchema),
};
