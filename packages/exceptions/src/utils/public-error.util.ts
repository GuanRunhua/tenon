import { TENON_ERRORS } from "#/constants/tenon-errors.constants.ts";
import { publicErrorSchema } from "#/schemas/public-error.schema.ts";
import type { TenonException } from "#/tenon-exception.base.ts";

import { toTenonException } from "./normalize-exception.util.ts";

// Public text always comes from the registry, never an exception's diagnostic message.
export function toPublicError(error: TenonException, requestId: string) {
  const exception = toTenonException(error);
  const definition = TENON_ERRORS[exception.code];
  return publicErrorSchema.parse({
    code: definition.code,
    codeNumber: definition.codeNumber,
    kind: definition.kind,
    message: definition.message,
    requestId,
    ...(exception.data !== undefined && { data: exception.data }),
  });
}
