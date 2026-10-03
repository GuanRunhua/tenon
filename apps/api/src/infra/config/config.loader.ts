import { configSchema } from "./schemas/config.schema.ts";

export function loadConfig(source: unknown) {
  const result = configSchema.safeParse(source);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid API configuration: ${fields.join(", ")}`);
  }
  return result.data;
}
