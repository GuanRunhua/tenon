import { APIError, betterAuth } from "better-auth";
import { createAuthEndpoint, createAuthMiddleware } from "better-auth/api";

import type { Auth } from "#/infra/auth/auth.factory.ts";

// Fixed inputs exercise the SDK's public extension points without changing production endpoints.
export const AUTH_RESPONSE_CASES = [
  ["bad-request", 400],
  ["forbidden", 403],
  ["rate-limit", 429],
  ["cookie", 200],
  ["redirect", 302],
  ["endpoint-error", 500],
  ["callback-error", 500],
  ["unexpected", 500],
] as const;

// Fixture errors retain an identifiable cause so request association can be checked after async work.
function createFailure(request: Request | undefined, isApiError: boolean) {
  const id = request?.headers.get("x-request-id") ?? "fixture";
  const error = isApiError
    ? new APIError("INTERNAL_SERVER_ERROR", {
        code: "FIXTURE_INTERNAL",
        message: `fixture-api-${id}`,
      })
    : new Error(`fixture-error-${id}`);
  error.cause = new Error(`fixture-cause-${id}`);
  return error;
}

// Build real Better Auth endpoints/hooks around the production options; observations are test-owned.
export function createAuthObservationFixture(
  auth: Auth,
  observed?: (error: unknown, request?: Request) => void,
) {
  const plugin = {
    id: "auth-observation-fixture",
    onRequest: async (request: Request) => {
      if (new URL(request.url).pathname.endsWith("/on-request")) {
        const error = createFailure(request, false);
        observed?.(error, request);
        throw error;
      }
    },
    hooks: {
      before: [
        {
          matcher: (context: { request?: Request }) =>
            context.request?.url.endsWith("/observation/callback-error") ?? false,
          handler: createAuthMiddleware(async (context) => {
            const error = createFailure(context.request, true);
            observed?.(error, context.request);
            throw error;
          }),
        },
        {
          // A direct getSession call, as the RPC session middleware makes, failing like a database outage.
          matcher: (context: { path?: string; headers?: Headers }) =>
            context.path === "/get-session" &&
            context.headers?.get("x-fixture-scenario") === "library-error",
          handler: createAuthMiddleware(async (context) => {
            context.context.logger.error(
              "INTERNAL_SERVER_ERROR",
              createFailure(context.request, false),
            );
            throw new APIError("INTERNAL_SERVER_ERROR");
          }),
        },
      ],
    },
    endpoints: {
      observation: createAuthEndpoint(
        "/observation/:scenario",
        { method: "GET" },
        async (context) => {
          // Yield to interleave requests and expose accidental global request state.
          await new Promise((resolve) => setTimeout(resolve, 5));
          switch (context.params.scenario) {
            case "bad-request":
              throw new APIError("BAD_REQUEST", {
                code: "FIXTURE_BAD_REQUEST",
                message: "Invalid fixture input",
              });
            case "forbidden":
              throw new APIError("FORBIDDEN", {
                code: "FIXTURE_FORBIDDEN",
                message: "Fixture access denied",
              });
            case "rate-limit":
              throw new APIError(
                "TOO_MANY_REQUESTS",
                { code: "FIXTURE_LIMIT", message: "Try later" },
                { "retry-after": "17", "x-retry-after": "17" },
              );
            case "cookie":
              context.setCookie("fixture-a", "one", { httpOnly: true, path: "/" });
              context.setCookie("fixture-b", "two", { sameSite: "lax", path: "/" });
              return context.json({ ok: true });
            case "redirect":
              context.setCookie("fixture-redirect", "yes", { httpOnly: true, path: "/" });
              throw context.redirect("http://localhost:3000/destination");
            case "endpoint-error": {
              const error = createFailure(context.request, true);
              observed?.(error, context.request);
              throw error;
            }
            case "unexpected": {
              const error = createFailure(context.request, false);
              observed?.(error, context.request);
              throw error;
            }
            // Like getSession: the raw error goes only to the library logger, then a causeless 500.
            case "library-error":
              context.context.logger.error(
                "INTERNAL_SERVER_ERROR",
                createFailure(context.request, false),
              );
              throw new APIError("INTERNAL_SERVER_ERROR");
            // Like a swallowed background task: logged, yet the request still succeeds.
            case "library-handled":
              context.context.logger.error(
                "Failed to run background task:",
                createFailure(context.request, false),
              );
              return context.json({ ok: true });
            // Expected client errors are logged as text only.
            case "library-message":
              context.context.logger.error("Email is the same");
              throw new APIError("BAD_REQUEST", { message: "Email is the same" });
            default:
              return context.json({ ok: true });
          }
        },
      ),
    },
  };
  return betterAuth({ ...auth.options, plugins: [...auth.options.plugins, plugin] });
}

// Capture the complete native response while comparing request correlation separately.
export async function readAuthResponse(
  response: Pick<Response, "status" | "statusText" | "text"> & {
    headers: Iterable<[string, string]>;
  },
) {
  const headers = new Headers([...response.headers]);
  headers.delete("x-request-id");
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...headers],
    body: await response.text(),
  };
}
