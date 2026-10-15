import { z } from "zod";

import { toAuthException } from "#/lib/utils/auth-exception.util.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

const passkeyFailureSchema = z.object({ code: z.string().optional(), status: z.number() });
// The client's own codes for a browser failure that is not a WebAuthn error.
const LOCAL_CODES = new Set(["AUTH_CANCELLED", "UNKNOWN_ERROR"]);

// The passkey client returns every failure as `{ code, status }`. A rejected verification is the
// failure its per-call options recorded; WebAuthn (`ERROR_*`) and client codes are browser outcomes;
// anything else is the native rejection of the options request, which arrives without its response.
export function readPasskeyFailure(
  error: unknown,
  recorded: unknown,
): { browserCode: string } | { exception: unknown } {
  if (recorded !== undefined) {
    return { exception: recorded };
  }
  const failure = passkeyFailureSchema.safeParse(error);
  if (!failure.success) {
    return { exception: new TenonCommunicationException("malformed") };
  }
  const { code, status } = failure.data;
  if (code !== undefined && (code.startsWith("ERROR_") || LOCAL_CODES.has(code))) {
    return { browserCode: code };
  }
  return { exception: toAuthException(failure.data, { status, headers: new Headers() }) };
}
