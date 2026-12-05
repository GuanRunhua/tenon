import { z } from "zod";

import { TENON_ERRORS, TenonValidationException, toValidationIssues } from "@tenon/exceptions";

// Validate the client-owned header once and use PostgreSQL's lowercase UUID form throughout replay.
export function readIdempotencyKey(headers: Headers, isRequired: boolean): string | undefined {
  const value = headers.get("Idempotency-Key");
  if (value === null && !isRequired) {
    return undefined;
  }
  const key = z.uuid().safeParse(value);
  if (!key.success) {
    throw new TenonValidationException(TENON_ERRORS.BAD_REQUEST, {
      data: {
        issues: toValidationIssues(key.error.issues).map((issue) => ({
          ...issue,
          path: ["Idempotency-Key"],
        })),
      },
    });
  }
  return key.data.toLowerCase();
}
