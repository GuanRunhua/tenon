import { z } from "zod";

import { newPasswordFormSchema } from "#/lib/schemas/new-password-form.schema.ts";

// Current password requires presence; confirmation/new-password rules remain shared with guest setup/reset.
export const changePasswordFormSchema = newPasswordFormSchema.safeExtend({
  currentPassword: z.string().min(1),
});
