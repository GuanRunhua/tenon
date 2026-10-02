import { z } from "zod";

export const configSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
  TRUSTED_IP_HEADER: z.string().regex(/^[a-zA-Z0-9-]+$/),
  APP_VERSION: z.string().min(1),
  APP_COMMIT: z.string().min(1),
  LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
});

export type Config = z.infer<typeof configSchema>;
