import { z } from "zod";

import { TENON_ERRORS } from "#/constants/tenon-errors.constants.ts";
import { publicErrorSchema } from "#/schemas/public-error.schema.ts";
import {
  TenonBusinessException,
  TenonConflictException,
  TenonForbiddenException,
  TenonInternalException,
  TenonNotFoundException,
  TenonUnauthorizedException,
  TenonValidationException,
} from "#/tenon-exception.base.ts";

// Only server semantic exceptions are trusted; arbitrary throws retain their original value as cause.
export function toTenonException(error: unknown) {
  if (
    !(
      error instanceof TenonBusinessException ||
      error instanceof TenonConflictException ||
      error instanceof TenonForbiddenException ||
      error instanceof TenonInternalException ||
      error instanceof TenonNotFoundException ||
      error instanceof TenonUnauthorizedException ||
      error instanceof TenonValidationException
    )
  ) {
    return new TenonInternalException({ cause: error });
  }
  const definition = TENON_ERRORS[error.code];
  const parsed = publicErrorSchema.safeParse({
    code: definition.code,
    codeNumber: definition.codeNumber,
    kind: definition.kind,
    message: definition.message,
    ...(error.data !== undefined && { data: error.data }),
  });
  // The rejected exception stays the cause, so its code, throw site and cause chain reach the log.
  if (!parsed.success) {
    return new TenonInternalException({
      message: `Invalid public error data for ${error.code}: ${z.prettifyError(parsed.error)}`,
      cause: error,
    });
  }
  return error;
}
