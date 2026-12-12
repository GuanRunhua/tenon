import type { BetterAuthClientOptions } from "better-auth/client";
import { z } from "zod";

import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { DemoReadOnlyError, isDemoMode } from "./demo-mode.util.ts";
import { fetchBody, isGatewayStatus, toResponse } from "./fetch.util.ts";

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
  TENON_ERRORS.PASSKEY_CONFIRMATION_REQUIRED,
  TENON_ERRORS.PASSKEY_NOT_FOUND,
  TENON_ERRORS.AUTHENTICATION_FAILED,
  TENON_ERRORS.CHALLENGE_NOT_FOUND,
];

const DEMO_AUTH_REQUESTS = new Set([
  "GET /api/auth/get-session",
  "POST /api/auth/sign-in/email",
  "POST /api/auth/sign-out",
]);
// Native Auth answers with JSON or an empty body, success or failure; any other nonempty body is a
// proxy or CDN page, neither an Auth result nor a server error with a number. Gateway statuses keep
// their own classification.
export const fetchAuth: typeof globalThis.fetch = async (input, init) => {
  if (isDemoMode()) {
    const request = input instanceof Request ? input : undefined;
    const origin = globalThis.location?.origin ?? "http://localhost";
    const url = new URL(input instanceof Request ? input.url : input, origin);
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    if (url.origin !== origin || !DEMO_AUTH_REQUESTS.has(`${method} ${url.pathname}`)) {
      throw new DemoReadOnlyError();
    }
  }
  const result = await fetchBody(input, init);
  const { response, bytes } = result;
  if (isGatewayStatus(response.status)) {
    return toResponse(result);
  }
  const text = bytes === null ? "" : new TextDecoder().decode(bytes);
  if (text.length === 0) {
    return toResponse(result);
  }
  if (response.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
    throw new TenonCommunicationException("malformed");
  }
  try {
    JSON.parse(text);
  } catch (cause) {
    throw new TenonCommunicationException("malformed", { cause });
  }
  return toResponse(result);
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
// A failure returned without its response passes only its status and empty headers.
export function toAuthException(error: unknown, response: Pick<Response, "status" | "headers">) {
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

// The passkey client sends with `throw: false` and turns a thrown failure into a generic result
// code, so these per-call options record the normalized failure instead: a rejection with its own
// response header, or the transport failure the client would otherwise hide.
export function createAuthFailureRecorder() {
  let failure: unknown;
  const fetchOptions = {
    retry: 0,
    customFetchImpl: async (input, init) => {
      try {
        return await fetchAuth(input, init);
      } catch (error) {
        failure = error;
        throw error;
      }
    },
    onError: ({ error, response }) => {
      failure = toAuthException(error, response);
    },
  } satisfies NonNullable<BetterAuthClientOptions["fetchOptions"]>;
  return { fetchOptions, getFailure: () => failure };
}
