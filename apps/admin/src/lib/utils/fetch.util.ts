import { TenonCommunicationException } from "@tenon/exceptions";

// A new W3C trace per request (version 00, sampled), so the API's log lines carry its trace ID.
function createTraceparent() {
  const toHex = (bytes: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  return `00-${toHex(16)}-${toHex(8)}-01`;
}

// Fetch can fail after headers arrive; complete these finite responses inside the transport boundary.
export const fetchWithTransportErrors: typeof globalThis.fetch = async (input, init) => {
  try {
    // init.headers replaces a Request input's headers in fetch, so start from whichever applies.
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    headers.set("traceparent", createTraceparent());
    const response = await globalThis.fetch(input, { ...init, headers });
    // Read a clone so SDK decoders retain the original response, headers, cookies and body.
    await response.clone().arrayBuffer();
    return response;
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
};

// These statuses normally come from a proxy when the API cannot supply its own error response.
export function isGatewayStatus(status: number) {
  return status === 502 || status === 503 || status === 504;
}
