import { z } from "zod";

export const configSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
    TRUSTED_IP_HEADER: z.string().regex(/^[a-zA-Z0-9-]+$/),
    APP_VERSION: z.string().min(1),
    APP_COMMIT: z.string().min(1),
    // Defaults to production so that a forgotten setting fails closed.
    APP_ENV: z.enum(["development", "test", "production"]).default("production"),
    // Unset means no provider, which leaves password reset unavailable.
    EMAIL_PROVIDER: z.enum(["log"]).optional(),
    LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  })
  // The log provider writes reset links and email addresses, which production logs must not hold.
  .refine((config) => !(config.EMAIL_PROVIDER === "log" && config.APP_ENV === "production"), {
    path: ["EMAIL_PROVIDER"],
  });

export type Config = z.infer<typeof configSchema>;
