import { z } from "zod";

export const emailTemplateVariablesSchemas = {
  "auth.password-reset": z.object({ url: z.url() }),
  "auth.two-factor-code": z.object({ code: z.string().regex(/^\d{6}$/) }),
  "user.welcome": z.object({ url: z.url() }),
  "user.password-reset": z.object({ url: z.url() }),
} as const;
