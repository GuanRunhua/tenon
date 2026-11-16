import { expect, it, vi } from "vite-plus/test";

import { fetchWithTransportErrors } from "./fetch.util.ts";

it("sends a new traceparent on every request and keeps headers from init and from a Request input", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null));
  await fetchWithTransportErrors("/api/rpc/account/me", {
    method: "POST",
    headers: { "x-from-init": "init" },
    credentials: "include",
  });
  await fetchWithTransportErrors(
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
