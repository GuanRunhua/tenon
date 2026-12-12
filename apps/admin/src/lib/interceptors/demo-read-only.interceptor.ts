import type { RPCLinkOptions } from "@orpc/client/fetch";

import { DemoReadOnlyError, isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import type { orpcContract } from "@tenon/contracts";

type Contract = typeof orpcContract;
type RpcPath = {
  [Module in keyof Contract]: `${Module}.${keyof Contract[Module] & string}`;
}[keyof Contract];

// A new RPC is not a demo read until it is reviewed, even if it uses no write key.
const DEMO_READS = new Set<string>([
  "account.getSignInOptions",
  "account.getTwoFactorStatus",
  "account.listPasskeys",
  "account.listSecurityActivity",
  "account.listSessions",
  "account.me",
  "auditLog.getTarget",
  "auditLog.list",
  "email.getTemplate",
  "email.getTemplatePreview",
  "email.listMessages",
  "email.listTemplates",
  "role.list",
  "user.list",
] satisfies RpcPath[]);

// Keep trial form values in the browser, before the link serializes or sends them.
export const restrictDemoRpc: NonNullable<RPCLinkOptions<object>["interceptors"]>[number] = async (
  options,
) => {
  if (isDemoMode() && !DEMO_READS.has(options.path.join("."))) {
    throw new DemoReadOnlyError();
  }
  return options.next();
};
