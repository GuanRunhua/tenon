import type { z } from "zod";

import { TenonCommunicationException } from "@tenon/exceptions";

// A malformed credential ACK can follow a committed write; recovery must never repeat it.
export function parseNativeAuthResult<Schema extends z.ZodType>(
  schema: Schema,
  response: unknown,
): z.output<Schema> {
  const result = schema.safeParse(response);
  if (!result.success) {
    throw new TenonCommunicationException("malformed");
  }
  return result.data;
}
