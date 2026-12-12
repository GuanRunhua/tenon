import { TenonInternalException } from "@tenon/exceptions";

import type { Config } from "./schemas/config.schema.ts";
import { configSchema, demoConfigSchema } from "./schemas/config.schema.ts";

// Demo entry points select the stricter schema directly, never from an environment flag.
export function loadConfig(source: unknown, runtime: "standard" | "demo" = "standard"): Config {
  const result = (runtime === "demo" ? demoConfigSchema : configSchema).safeParse(source);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new TenonInternalException({
      message: `Invalid API configuration: ${fields.join(", ")}`,
      cause: result.error,
    });
  }
  return result.data;
}
