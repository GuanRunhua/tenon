import { access } from "#/common/utils/access.util.ts";
import { idempotency } from "#/common/utils/idempotency.util.ts";
import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { ROLE_POLICIES } from "./constants/role-policies.constants.ts";
import { roleSearchConfig } from "./factories/role-search.factory.ts";
import { addRoleMembersInputSchema } from "./schemas/add-role-members.schema.ts";
import { createRoleInputSchema } from "./schemas/create-role.schema.ts";
import { deleteRoleOutputSchema, undoDeleteRoleInputSchema } from "./schemas/delete-role.schema.ts";
import { removeRoleMemberInputSchema } from "./schemas/remove-role-member.schema.ts";
import { roleTargetSchema } from "./schemas/role-target.schema.ts";
import { updateRoleInputSchema } from "./schemas/update-role.schema.ts";
const ROLE_STATE_ERRORS = {
  [TENON_ERRORS.ROLE_STATE_CONFLICT.code]: {
    message: TENON_ERRORS.ROLE_STATE_CONFLICT.message,
    data: rpcErrorDataSchema,
  },
};
const EDIT_CONFLICT_ERRORS = {
  [TENON_ERRORS.EDIT_CONFLICT.code]: {
    message: TENON_ERRORS.EDIT_CONFLICT.message,
    data: rpcErrorDataSchema,
  },
};
const ROLE_NAME_ERRORS = {
  [TENON_ERRORS.ROLE_NAME_TAKEN.code]: {
    message: TENON_ERRORS.ROLE_NAME_TAKEN.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.code]: {
    message: TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.message,
    data: rpcErrorDataSchema,
  },
};
const ROLE_KEY_ERRORS = {
  [TENON_ERRORS.ROLE_KEY_TAKEN.code]: {
    message: TENON_ERRORS.ROLE_KEY_TAKEN.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.code]: {
    message: TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.message,
    data: rpcErrorDataSchema,
  },
};
const MEMBER_ERRORS = {
  ...ROLE_STATE_ERRORS,
  [TENON_ERRORS.USER_PROTECTED.code]: {
    message: TENON_ERRORS.USER_PROTECTED.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.USER_STATE_CONFLICT.code]: {
    message: TENON_ERRORS.USER_STATE_CONFLICT.message,
    data: rpcErrorDataSchema,
  },
};
export const roleContract = {
  list: base
    .meta(access(ROLE_POLICIES.list))
    .input(roleSearchConfig.offsetInput)
    .output(roleSearchConfig.offsetOutput),
  create: base
    .meta(access(ROLE_POLICIES.create), idempotency("required"))
    .errors({ ...ROLE_KEY_ERRORS, ...ROLE_NAME_ERRORS })
    .input(createRoleInputSchema)
    .output(roleTargetSchema),
  update: base
    .meta(access(ROLE_POLICIES.update))
    .errors({ ...ROLE_STATE_ERRORS, ...ROLE_NAME_ERRORS, ...EDIT_CONFLICT_ERRORS })
    .input(updateRoleInputSchema)
    .output(roleTargetSchema),
  delete: base
    .meta(access(ROLE_POLICIES.delete))
    .errors({ ...ROLE_STATE_ERRORS, ...EDIT_CONFLICT_ERRORS })
    .input(roleTargetSchema)
    .output(deleteRoleOutputSchema),
  undoDelete: base
    .meta(access(ROLE_POLICIES.undoDelete))
    .errors({ ...MEMBER_ERRORS, ...EDIT_CONFLICT_ERRORS })
    .input(undoDeleteRoleInputSchema)
    .output(roleTargetSchema),
  restore: base
    .meta(access(ROLE_POLICIES.restore))
    .errors({ ...ROLE_STATE_ERRORS, ...ROLE_KEY_ERRORS, ...ROLE_NAME_ERRORS })
    .input(roleTargetSchema)
    .output(roleTargetSchema),
  addMembers: base
    .meta(access(ROLE_POLICIES.addMembers))
    .errors(MEMBER_ERRORS)
    .input(addRoleMembersInputSchema)
    .output(roleTargetSchema),
  removeMember: base
    .meta(access(ROLE_POLICIES.removeMember))
    .errors(MEMBER_ERRORS)
    .input(removeRoleMemberInputSchema)
    .output(roleTargetSchema),
};
