import { os } from "#/infra/orpc/procedure.base.ts";
import type { Actor, RequestContext } from "#/infra/orpc/types/request-context.types.ts";
import type { AuditRequest } from "#/modules/audit-log/types/audit-log.types.ts";
import { TENON_ERRORS, TenonUnauthorizedException } from "@tenon/exceptions";

import { listUsers } from "./services/user-list.service.ts";
import {
  changeUserState,
  createUser,
  resetUserPassword,
  updateUser,
} from "./services/user.service.ts";

// Only the trusted IP header and normalized request ID enter business audit data.
function createAuditRequest(context: RequestContext & { actor: Actor | null }): AuditRequest {
  if (!context.actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return {
    actorId: context.actor.id,
    requestId: context.requestId,
    ipAddress: context.headers.get(context.config.TRUSTED_IP_HEADER),
    userAgent: context.headers.get("user-agent"),
    log: context.log,
  };
}

export const userRouter = {
  list: os.user.list.handler(({ context, input }) => listUsers(context.db, input)),
  create: os.user.create.handler(({ context, input }) =>
    createUser(context.db, context.auth, context.config, createAuditRequest(context), input),
  ),
  update: os.user.update.handler(({ context, input }) =>
    updateUser(context.db, createAuditRequest(context), input),
  ),
  disable: os.user.disable.handler(({ context, input }) =>
    changeUserState(context.db, createAuditRequest(context), input.userId, "disable"),
  ),
  enable: os.user.enable.handler(({ context, input }) =>
    changeUserState(context.db, createAuditRequest(context), input.userId, "enable"),
  ),
  delete: os.user.delete.handler(({ context, input }) =>
    changeUserState(context.db, createAuditRequest(context), input.userId, "delete"),
  ),
  restore: os.user.restore.handler(({ context, input }) =>
    changeUserState(context.db, createAuditRequest(context), input.userId, "restore"),
  ),
  resetPassword: os.user.resetPassword.handler(({ context, input }) =>
    resetUserPassword(context.db, context.auth, context.config, createAuditRequest(context), input),
  ),
};
