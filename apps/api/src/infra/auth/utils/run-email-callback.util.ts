import { tryGetContext } from "hono/context-storage";

import type { AuthObservationVariables } from "#/infra/auth/types/auth-observation.types.ts";
import type { EmailTemplateKey } from "@tenon/email-templates";

export async function runEmailCallback(
  templateKey: EmailTemplateKey,
  userId: string,
  callback: (requestId: string | undefined) => Promise<unknown>,
) {
  const context = tryGetContext<{ Variables: AuthObservationVariables }>();
  const log = context?.get("log");
  const requestId = context?.get("requestId");
  try {
    await callback(requestId);
  } catch (error) {
    log?.error("Email callback failed", { error, templateKey, phase: "auth.callback", userId });
  }
}
