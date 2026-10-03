import { DatabaseError } from "pg";

const TRANSPORT_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
]);
const SQLSTATE_PATTERN = /^[0-9A-Z]{5}$/;
const CONSTRAINT_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/;

export function describeError(error: unknown) {
  const fields: Record<string, string> = {
    errorName: error instanceof Error ? error.constructor.name : "UnknownError",
  };
  let current = error;
  // A fixed bound also terminates cyclic causes; exception text and data stay private.
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    if (depth > 0) {
      fields.causeName = current.constructor.name;
    }
    if (current instanceof DatabaseError) {
      if (current.code && SQLSTATE_PATTERN.test(current.code)) {
        fields.code = current.code;
      }
      if (current.constraint && CONSTRAINT_PATTERN.test(current.constraint)) {
        fields.constraint = current.constraint;
      }
    } else if (
      "code" in current &&
      typeof current.code === "string" &&
      TRANSPORT_ERROR_CODES.has(current.code)
    ) {
      fields.code = current.code;
    }
    current = current.cause;
  }
  return fields;
}
