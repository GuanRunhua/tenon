import { os } from "#/infra/orpc/procedure.base.ts";
import { createAuditRequest } from "#/modules/audit-log/utils/audit-request.util.ts";

import { listRoles } from "./services/role-list.service.ts";
import {
  addRoleMembers,
  changeRoleState,
  createRole,
  removeRoleMember,
  updateRole,
} from "./services/role.service.ts";
export const roleRouter = {
  list: os.role.list.handler(({ context, input }) => listRoles(context.db, input)),
  create: os.role.create.handler(({ context, input }) =>
    createRole(context.db, createAuditRequest(context), input),
  ),
  update: os.role.update.handler(({ context, input }) =>
    updateRole(context.db, createAuditRequest(context), input),
  ),
  delete: os.role.delete.handler(({ context, input }) =>
    changeRoleState(context.db, createAuditRequest(context), input.roleId, "delete"),
  ),
  restore: os.role.restore.handler(({ context, input }) =>
    changeRoleState(context.db, createAuditRequest(context), input.roleId, "restore"),
  ),
  addMembers: os.role.addMembers.handler(({ context, input }) =>
    addRoleMembers(context.db, createAuditRequest(context), input),
  ),
  removeMember: os.role.removeMember.handler(({ context, input }) =>
    removeRoleMember(context.db, createAuditRequest(context), input),
  ),
};
