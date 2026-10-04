import { TenonCommunicationException } from "@tenon/exceptions";

// Fetch can fail after headers arrive; complete these finite responses inside the transport boundary.
export const fetchWithTransportErrors: typeof globalThis.fetch = async (input, init) => {
  try {
    const response = await globalThis.fetch(input, init);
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
