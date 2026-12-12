import { os } from "#/infra/orpc/orpc.base.ts";
import { createAuditRequest } from "#/modules/audit-log/utils/audit-request.util.ts";

import { listRoles } from "./services/role-list.service.ts";
import {
  addRoleMembers,
  createRole,
  deleteRole,
  removeRoleMember,
  restoreRole,
  undoRoleDeletion,
  updateRole,
} from "./services/role.service.ts";
export const roleRouter = {
  list: os.role.list.handler(({ context, input }) =>
    listRoles(context.db, input, Boolean(context.config.DEMO_ACTOR_ID)),
  ),
  create: os.role.create.handler(({ context, input }) =>
    createRole(context.db, createAuditRequest(context), input),
  ),
  update: os.role.update.handler(({ context, input }) =>
    updateRole(context.db, createAuditRequest(context), input),
  ),
  delete: os.role.delete.handler(({ context, input }) =>
    deleteRole(context.db, createAuditRequest(context), input.roleId),
  ),
  undoDelete: os.role.undoDelete.handler(({ context, input }) =>
    undoRoleDeletion(context.db, createAuditRequest(context), input),
  ),
  restore: os.role.restore.handler(({ context, input }) =>
    restoreRole(context.db, createAuditRequest(context), input.roleId),
  ),
  addMembers: os.role.addMembers.handler(({ context, input }) =>
    addRoleMembers(context.db, createAuditRequest(context), input),
  ),
  removeMember: os.role.removeMember.handler(({ context, input }) =>
    removeRoleMember(context.db, createAuditRequest(context), input),
  ),
};
