import { expect, it, vi } from "vite-plus/test";

import { fetchBody, toResponse } from "./fetch.util.ts";

it("sends a new traceparent on every request and keeps headers from init and from a Request input", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null));
  await fetchBody("/api/rpc/account/me", {
    method: "POST",
    headers: { "x-from-init": "init" },
    credentials: "include",
  });
  await fetchBody(
    new Request("http://localhost/api/auth/get-session", {
      headers: { "x-from-request": "request" },
    }),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  const [first, second] = fetch.mock.calls.map(([, init]) => new Headers(init?.headers));
  expect(fetch.mock.calls[0]?.[0]).toBe("/api/rpc/account/me");
  expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: "POST", credentials: "include" });
  expect(first?.get("x-from-init")).toBe("init");
  expect(second?.get("x-from-request")).toBe("request");
  const traceparents = [first?.get("traceparent"), second?.get("traceparent")];
  for (const traceparent of traceparents) {
    expect(traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  }
  expect(traceparents[0]).not.toBe(traceparents[1]);
});

it("passes a null-body response through unread", async () => {
  const noContent = new Response(null, { status: 204 });
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(noContent);
  const arrayBuffer = vi.spyOn(noContent, "arrayBuffer");
  const result = await fetchBody("/api/rpc/account/me");
  expect(result.bytes).toBeNull();
  expect(arrayBuffer).not.toHaveBeenCalled();
  expect(toResponse(result)).toBe(noContent);
});

it("reads a body once as bytes and rebuilds it unchanged with the original status and headers", async () => {
  // A UTF-8 byte-order mark is lost when bytes are decoded to a string and encoded again, and a
  // string body would add a Content-Type that this response does not have.
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('{"json":{}}')]);
  const original = new Response(bytes, {
    status: 201,
    statusText: "Created",
    headers: { "x-request-id": "rebuilt" },
  });
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(original);
  const arrayBuffer = vi.spyOn(original, "arrayBuffer");
  const rebuilt = toResponse(await fetchBody("/api/rpc/account/me"));
  expect(arrayBuffer).toHaveBeenCalledTimes(1);
  expect(rebuilt).toMatchObject({ status: 201, statusText: "Created" });
  expect([...rebuilt.headers]).toStrictEqual([...original.headers]);
  expect(new Uint8Array(await rebuilt.arrayBuffer())).toStrictEqual(bytes);
});
