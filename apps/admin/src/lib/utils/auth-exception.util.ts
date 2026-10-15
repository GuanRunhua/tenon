import type { BetterAuthClientOptions } from "better-auth/client";
import { z } from "zod";

import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { fetchWithTransportErrors, isGatewayStatus } from "./fetch.util.ts";

const authErrorSchema = z.object({ code: z.string().optional() });
const AUTH_ERRORS = [
  TENON_ERRORS.INVALID_EMAIL_OR_PASSWORD,
  TENON_ERRORS.ACCOUNT_DISABLED,
  TENON_ERRORS.UNAUTHORIZED,
  TENON_ERRORS.PASSWORD_SETUP_REQUIRED,
  TENON_ERRORS.INVALID_TOKEN,
  TENON_ERRORS.INVALID_PASSWORD,
  TENON_ERRORS.RESET_PASSWORD_DISABLED,
  TENON_ERRORS.TOO_MANY_REQUESTS,
  TENON_ERRORS.INVALID_CODE,
  TENON_ERRORS.INVALID_BACKUP_CODE,
  TENON_ERRORS.TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE,
  TENON_ERRORS.INVALID_TWO_FACTOR_COOKIE,
  TENON_ERRORS.OTP_HAS_EXPIRED,
  TENON_ERRORS.TOTP_ALREADY_ENABLED,
  TENON_ERRORS.TWO_FACTOR_NOT_ENABLED,
  TENON_ERRORS.OTP_NOT_CONFIGURED,
  TENON_ERRORS.OTP_NOT_ENABLED,
  TENON_ERRORS.TOTP_NOT_ENABLED,
  TENON_ERRORS.TOTP_NOT_CONFIGURED,
  TENON_ERRORS.BACKUP_CODES_NOT_ENABLED,
  TENON_ERRORS.ACCOUNT_TEMPORARILY_LOCKED,
];

// Native Auth answers with JSON or an empty body, success or failure; any other nonempty body is a
// proxy or CDN page, neither an Auth result nor a server error with a number. Gateway statuses keep
// their own classification.
const fetchAuth: typeof globalThis.fetch = async (input, init) => {
  const response = await fetchWithTransportErrors(input, init);
  if (isGatewayStatus(response.status)) {
    return response;
  }
  const body = await response.clone().text();
  if (body.length > 0) {
    if (response.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
      throw new TenonCommunicationException("malformed");
    }
    try {
      JSON.parse(body);
    } catch (cause) {
      throw new TenonCommunicationException("malformed", { cause });
    }
  }
  return response;
};

// Preserve a server-supplied delay as fixed display data, without a timer or an automatic retry.
function readRetryDelay(headers: Headers) {
  for (const value of [headers.get("retry-after"), headers.get("x-retry-after")]) {
    if (value === null) {
      continue;
    }
    let seconds: number | undefined;
    if (/^\d+$/.test(value)) {
      seconds = Number(value);
    } else {
      const timestamp = Date.parse(value);
      if (Number.isFinite(timestamp) && new Date(timestamp).toUTCString() === value) {
        seconds = Math.ceil((timestamp - Date.now()) / 1000);
      }
    }
    const parsed = TENON_ERRORS.TOO_MANY_REQUESTS.data.safeParse({ retryAfterSeconds: seconds });
    if (parsed.success) {
      return parsed.data;
    }
  }
  return undefined;
}

// Native Auth messages are never UI copy; registered codes and the matching response header carry identity.
export function toAuthException(error: unknown, response: Response) {
  const parsed = authErrorSchema.safeParse(error);
  const status = response.status;
  const requestId = response.headers.get("x-request-id") || undefined;
  if (isGatewayStatus(status)) {
    return new TenonCommunicationException("gateway", { cause: error });
  }
  const nativeDefinition =
    AUTH_ERRORS.find((entry) => parsed.success && entry.code === parsed.data.code) ??
    TENON_ERRORS.INTERNAL_SERVER_ERROR;
  const definition =
    status === 429 && nativeDefinition.code !== TENON_ERRORS.ACCOUNT_TEMPORARILY_LOCKED.code
      ? TENON_ERRORS.TOO_MANY_REQUESTS
      : nativeDefinition;
  return new TenonRemoteException(
    {
      code: definition.code,
      codeNumber: definition.codeNumber,
      kind: definition.kind,
      message: definition.message,
      ...(requestId && { requestId }),
      ...(definition.code === TENON_ERRORS.TOO_MANY_REQUESTS.code && {
        data: readRetryDelay(response.headers),
      }),
    },
    { cause: error },
  );
}

// Per-call native hooks associate each failure with its own response, including concurrent requests.
export const AUTH_FETCH_OPTIONS = {
  throw: true,
  retry: 0,
  customFetchImpl: fetchAuth,
  onError: ({ error, response }) => {
    throw toAuthException(error, response);
  },
} satisfies NonNullable<BetterAuthClientOptions["fetchOptions"]>;
