import type { Middleware } from "@orpc/server";

import type { IdempotencyRequest } from "#/infra/idempotency/types/idempotency.types.ts";
import { fingerprintInput } from "#/infra/idempotency/utils/fingerprint.util.ts";
import { IdempotentReplay } from "#/infra/idempotency/utils/idempotency-record.util.ts";
import type { Actor, RequestContext } from "#/infra/orpc/types/request-context.types.ts";

// Appending at the implemented leaf keeps both validated input and replayed output inside the schemas.
export const idempotencyMiddleware: Middleware<
  RequestContext & { actor: Actor | null; idempotencyKey?: string },
  { idempotency?: IdempotencyRequest },
  unknown,
  unknown,
  Record<never, never>
> = async ({ context, path, next }, input) => {
  if (!context.idempotencyKey || !context.actor) {
    return next();
  }
  const idempotency: IdempotencyRequest = {
    actorId: context.actor.id,
    procedure: path.join("."),
    key: context.idempotencyKey,
    fingerprint: await fingerprintInput(context.config.BETTER_AUTH_SECRET, input),
  };
  try {
    return await next({ context: { idempotency } });
  } catch (error) {
    if (error instanceof IdempotentReplay) {
      return { output: error.response ?? undefined, context: {} };
    }
    throw error;
  }
};
