import { tryGetContext } from "hono/context-storage";

import type { TenonRequestVariables } from "#/infra/orpc/types/request-variables.types.ts";
import type { CurrentEmailTemplateKey } from "@tenon/email-templates";

export async function runEmailCallback(
  templateKey: CurrentEmailTemplateKey,
  userId: string,
  callback: (requestId: string | undefined, traceId: string | undefined) => Promise<unknown>,
) {
  const context = tryGetContext<{ Variables: TenonRequestVariables }>();
  const log = context?.get("log");
  const requestId = context?.get("requestId");
  const traceId = context?.get("traceId");
  try {
    await callback(requestId, traceId);
  } catch (error) {
    log?.error("Email callback failed", { error, templateKey, phase: "auth.callback", userId });
  }
}
