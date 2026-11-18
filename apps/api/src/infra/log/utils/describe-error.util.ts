import { DrizzleQueryError } from "drizzle-orm";

import { TenonException } from "@tenon/exceptions";

// Select diagnostic fields explicitly; arbitrary error properties can contain request or database data.
function describeValue(value: unknown) {
  if (value instanceof DrizzleQueryError) {
    // Its message and stack repeat bound parameters, such as passwords, tokens or email addresses.
    const message = `Failed query: ${value.query}`;
    return {
      type: value.constructor.name,
      message,
      stack: value.stack?.replace(value.message, () => message),
    };
  }
  if (value instanceof Error) {
    return {
      type: value.constructor.name,
      message: value.message,
      stack: value.stack,
      ...(value instanceof TenonException && {
        kind: value.kind,
        ...("code" in value && { code: value.code }),
      }),
    };
  }
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint" ||
    typeof value === "symbol"
  ) {
    return { type: typeof value, message: String(value) };
  }
  return { type: value === null ? "null" : typeof value };
}

// Keep the original message and stack, minus SQL parameters, with at most five distinct causes even
// for cyclic chains.
export function describeError(error: unknown) {
  const causes: ReturnType<typeof describeValue>[] = [];
  const seen = new Set<unknown>([error]);
  let current = error instanceof Error ? error.cause : undefined;
  while (current !== undefined && causes.length < 5 && !seen.has(current)) {
    seen.add(current);
    causes.push(describeValue(current));
    current = current instanceof Error ? current.cause : undefined;
  }
  return { ...describeValue(error), causes };
}
