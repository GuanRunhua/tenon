import type { IdempotencyRequest } from "#/infra/idempotency/types/idempotency.types.ts";
import type { Actor, RequestContext } from "#/infra/orpc/types/request-context.types.ts";
import type { AuditRequest } from "#/modules/audit-log/types/audit-log.types.ts";
import { TENON_ERRORS, TenonUnauthorizedException } from "@tenon/exceptions";
// Only configured trusted request fields enter business history; raw request bodies never do.
export function createAuditRequest(
  context: RequestContext & { actor: Actor | null; idempotency?: IdempotencyRequest },
): AuditRequest {
  if (!context.actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return {
    actorId: context.actor.id,
    requestId: context.requestId,
    traceId: context.traceId,
    ipAddress: context.headers.get(context.config.TRUSTED_IP_HEADER),
    userAgent: context.headers.get("user-agent"),
    log: context.log,
    idempotency: context.idempotency,
  };
}
