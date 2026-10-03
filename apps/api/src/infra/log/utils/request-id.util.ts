const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function getRequestId(headers: Headers) {
  const requestId = headers.get("x-request-id");
  return requestId && REQUEST_ID_PATTERN.test(requestId) ? requestId : crypto.randomUUID();
}
