// W3C Trace Context Level 1 §3.2: lowercase hex, version ff is invalid and all-zero IDs are invalid.
// Version 00 ends after its flags; a later version may append fields after a dash.
const TRACEPARENT_PATTERN =
  /^(?!ff)([\da-f]{2})-(?!0{32})([\da-f]{32})-(?!0{16})[\da-f]{16}-[\da-f]{2}(-.*)?$/;

// Lowercase hex from the Web Crypto source that Node and workerd both provide.
function createRandomHex(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

// Continues the caller's trace when its traceparent is valid; otherwise the request starts a new one.
export function getTraceId(headers: Headers) {
  const match = TRACEPARENT_PATTERN.exec(headers.get("traceparent") ?? "");
  const [, version, traceId, extension] = match ?? [];
  return traceId && (version !== "00" || extension === undefined) ? traceId : createRandomHex(16);
}

// Lets the Worker hand a trace ID it generated to the app, as it does with the request ID.
export function createTraceparent(traceId: string) {
  return `00-${traceId}-${createRandomHex(8)}-01`;
}
