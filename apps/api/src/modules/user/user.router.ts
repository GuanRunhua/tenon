import { os } from "#/infra/orpc/orpc.base.ts";
import { createAuditRequest } from "#/modules/audit-log/utils/audit-request.util.ts";

import { listUsers } from "./services/user-list.service.ts";
import {
  changeUserState,
  createUser,
  deleteUser,
  undoUserDeletion,
  resetUserPassword,
  updateUser,
  setUserRoles,
  sendUserWelcomeEmail,
  revokeUserSessions,
} from "./services/user.service.ts";

export const userRouter = {
  list: os.user.list.handler(({ context, input }) =>
    listUsers(context.db, input, Boolean(context.config.DEMO_ACTOR_ID)),
  ),
  create: os.user.create.handler(({ context, input }) =>
    createUser(context.db, context.auth, createAuditRequest(context), input),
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
    deleteUser(context.db, createAuditRequest(context), input.userId),
  ),
  undoDelete: os.user.undoDelete.handler(({ context, input }) =>
    undoUserDeletion(context.db, createAuditRequest(context), input),
  ),
  restore: os.user.restore.handler(({ context, input }) =>
    changeUserState(context.db, createAuditRequest(context), input.userId, "restore"),
  ),
  resetPassword: os.user.resetPassword.handler(({ context, input }) =>
    resetUserPassword(
      context.db,
      context.auth,
      context.config,
      context.sendEmail,
      createAuditRequest(context),
      input,
    ),
  ),
  setRoles: os.user.setRoles.handler(({ context, input }) =>
    setUserRoles(context.db, createAuditRequest(context), input),
  ),
  sendWelcomeEmail: os.user.sendWelcomeEmail.handler(({ context, input }) =>
    sendUserWelcomeEmail(
      context.db,
      context.sendEmail,
      context.config,
      createAuditRequest(context),
      input,
    ),
  ),
  revokeSessions: os.user.revokeSessions.handler(({ context, input }) =>
    revokeUserSessions(context.db, createAuditRequest(context), input),
  ),
};
