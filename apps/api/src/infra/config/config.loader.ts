import { TenonInternalException } from "@tenon/exceptions";

import { configSchema } from "./schemas/config.schema.ts";

// Fail configuration at startup while preserving validator diagnostics for the owning catch point.
export function loadConfig(source: unknown) {
  const result = configSchema.safeParse(source);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new TenonInternalException({
      message: `Invalid API configuration: ${fields.join(", ")}`,
      cause: result.error,
    });
  }
  return result.data;
}
