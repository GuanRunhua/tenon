import { TenonCommunicationException } from "@tenon/exceptions";

// A new W3C trace per request (version 00, sampled), so the API's log lines carry its trace ID.
function createTraceparent() {
  const toHex = (bytes: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  return `00-${toHex(16)}-${toHex(8)}-01`;
}

// Fetch can fail after headers arrive; read these finite responses once inside the transport boundary.
export async function fetchBody(...[input, init]: Parameters<typeof globalThis.fetch>) {
  try {
    // init.headers replaces a Request input's headers in fetch, so start from whichever applies.
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    headers.set("traceparent", createTraceparent());
    const response = await globalThis.fetch(input, { ...init, headers });
    // A null-body status, or oRPC's manual redirect with status 0, has nothing to read.
    const bytes = response.body === null ? null : await response.arrayBuffer();
    return { response, bytes };
  } catch (error) {
    if (typeof error === "object" && error !== null && "name" in error) {
      if (error.name === "AbortError") {
        throw new TenonCommunicationException("cancelled", { cause: error });
      }
      if (error.name === "TimeoutError") {
        throw new TenonCommunicationException("timeout", { cause: error });
      }
    }
    if (error instanceof TypeError) {
      throw new TenonCommunicationException("network", { cause: error });
    }
    throw error;
  }
}

// The SDKs decode their own copy. A byte body adds no Content-Type, so they see the original
// headers; a null body keeps the original response, which `new Response` cannot rebuild at status 0.
export function toResponse({ response, bytes }: Awaited<ReturnType<typeof fetchBody>>) {
  if (bytes === null) {
    return response;
  }
  return new Response(bytes.byteLength === 0 ? null : bytes, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

// These statuses normally come from a proxy when the API cannot supply its own error response.
export function isGatewayStatus(status: number) {
  return status === 502 || status === 503 || status === 504;
}
