import { z } from "zod";

const commonConfigSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
  TRUSTED_IP_HEADER: z.string().regex(/^[a-zA-Z0-9-]+$/),
  APP_VERSION: z.string().min(1),
  APP_COMMIT: z.string().min(1),
  // Defaults to production so that a forgotten setting fails closed.
  APP_ENV: z.enum(["development", "test", "production"]).default("production"),
  EMAIL_ASSET_BASE_URL: z.preprocess(emptyToUndefined, z.url({ protocol: /^https?$/ }).optional()),
  LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
});

const emailProviderConfigSchema = z.discriminatedUnion("EMAIL_PROVIDER", [
  z.object({
    EMAIL_PROVIDER: z.literal("resend"),
    RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1)),
    EMAIL_FROM: z.preprocess(emptyToUndefined, z.string().min(1)),
    // Without it the delivery webhook route stays closed and the delivery log shows send status only.
    RESEND_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  }),
  z.object({
    EMAIL_PROVIDER: z.literal("log").optional(),
    RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    EMAIL_FROM: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  }),
]);

export const configSchema = z.preprocess(
  (source) =>
    typeof source === "object" &&
    source !== null &&
    "EMAIL_PROVIDER" in source &&
    source.EMAIL_PROVIDER === ""
      ? { ...source, EMAIL_PROVIDER: undefined }
      : source,
  z
    .intersection(commonConfigSchema, emailProviderConfigSchema)
    // The log provider writes live links and codes, which production logs must not hold.
    .refine((config) => !(config.EMAIL_PROVIDER === "log" && config.APP_ENV === "production"), {
      path: ["EMAIL_PROVIDER"],
    })
    .transform((config) => ({
      ...config,
      EMAIL_ASSET_BASE_URL: (
        config.EMAIL_ASSET_BASE_URL ?? new URL(config.BETTER_AUTH_URL).origin
      ).replace(/\/+$/, ""),
    })),
);

export type Config = z.infer<typeof configSchema>;

function emptyToUndefined(value: unknown) {
  return value === "" ? undefined : value;
}
