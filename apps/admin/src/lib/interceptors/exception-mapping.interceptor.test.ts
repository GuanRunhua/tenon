import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterContractClient } from "@orpc/contract";
import { expect, it, vi } from "vite-plus/test";

import type { orpcContract } from "@tenon/contracts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { fetchRpc, mapRpcException } from "./exception-mapping.interceptor.ts";

it("preserves native void successes with either no body or an empty response stream", async () => {
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
  );
  const fetch = vi.spyOn(globalThis, "fetch");
  const responses = [
    new Response(null),
    new Response(
      new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
    ),
  ];
  expect(responses).toHaveLength(2);
  for (const response of responses) {
    expect(response.headers.get("content-type")).toBeNull();
    fetch.mockResolvedValueOnce(response);
    await expect(
      client.account.completePasswordSetup({ newPassword: "Valid-password-123!" }),
    ).resolves.toBeUndefined();
  }
});

it("preserves errors from both native RPC envelopes and standalone HTTP DTOs", async () => {
  const dto = {
    code: "INTERNAL_SERVER_ERROR",
    codeNumber: 10007,
    kind: "internal",
    message: "Internal server error.",
    requestId: "worker-init-id",
  };
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
  );
  const fetch = vi.spyOn(globalThis, "fetch");
  const responses = [
    Response.json(dto, { status: 500 }),
    Response.json(dto, { status: 503 }),
    Response.json(
      {
        json: {
          defined: true,
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error.",
          data: { tenon: dto },
        },
      },
      { status: 500 },
    ),
  ];
  expect(responses).toHaveLength(3);
  for (const response of responses) {
    fetch.mockResolvedValueOnce(response);
    await expect(client.account.me()).rejects.toBeInstanceOf(TenonRemoteException);
  }
  fetch.mockResolvedValueOnce(Response.json(dto, { status: 500 }));
  await expect(client.account.me()).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
    codeNumber: 10007,
    requestId: "worker-init-id",
  });
});

it("preserves a wrapped 502 email delivery failure and its kind through the actual RPC client", async () => {
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
  );
  const dto = {
    ...TENON_ERRORS.EMAIL_DELIVERY_FAILED,
    data: { kind: "quota" },
    requestId: "email-delivery-failure",
  };
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    Response.json(
      {
        json: {
          defined: true,
          code: dto.code,
          message: dto.message,
          data: { tenon: dto },
        },
      },
      { status: 502 },
    ),
  );
  const result = client.user.sendWelcomeEmail({ userId: crypto.randomUUID() });
  await expect(result).rejects.toBeInstanceOf(TenonRemoteException);
  await expect(result).rejects.toMatchObject({
    code: "EMAIL_DELIVERY_FAILED",
    data: { kind: "quota" },
    requestId: "email-delivery-failure",
  });
});

it("distinguishes gateway, malformed, network, timeout and cancellation at the actual transport", async () => {
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
  );
  const fetch = vi.spyOn(globalThis, "fetch");
  const cases = [
    { response: new Response("proxy unavailable", { status: 502 }), reason: "gateway" },
    { response: new Response("proxy unavailable", { status: 503 }), reason: "gateway" },
    { response: new Response("proxy unavailable", { status: 504 }), reason: "gateway" },
    { response: new Response("not rpc", { status: 200 }), reason: "malformed" },
    { response: Response.json({ unexpected: true }), reason: "malformed" },
    {
      response: new Response("{broken", { headers: { "content-type": "application/json" } }),
      reason: "malformed",
    },
    {
      response: Response.json(
        { json: { defined: false, code: "FUTURE_ERROR", message: "private" } },
        { status: 500 },
      ),
      reason: "malformed",
    },
    { error: new TypeError("fetch failed"), reason: "network" },
    { error: new DOMException("timed out", "TimeoutError"), reason: "timeout" },
    { error: new DOMException("cancelled", "AbortError"), reason: "cancelled" },
  ];
  expect(cases).toHaveLength(10);
  for (const entry of cases) {
    if (entry.response) {
      fetch.mockResolvedValueOnce(entry.response);
    } else {
      fetch.mockRejectedValueOnce(entry.error);
    }
    await expect(client.account.me()).rejects.toMatchObject({
      kind: "communication",
      reason: entry.reason,
    });
  }
  expect(fetch).toHaveBeenCalledTimes(10);
});

it("keeps a local TypeError outside fetch as a local programming error", async () => {
  const error = new TypeError("interceptor bug");
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({
      url: "/api/rpc",
      fetch: fetchRpc,
      interceptors: [
        mapRpcException,
        () => {
          throw error;
        },
      ],
    }),
  );
  await expect(client.account.me()).rejects.toBe(error);
});

it("classifies transport failures after headers arrive without losing their cause", async () => {
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
  );
  const fetch = vi.spyOn(globalThis, "fetch");
  const failures = [
    { cause: new DOMException("cancelled while reading", "AbortError"), reason: "cancelled" },
    { cause: new DOMException("timed out while reading", "TimeoutError"), reason: "timeout" },
    { cause: new TypeError("connection ended while reading"), reason: "network" },
  ];
  expect(failures).toHaveLength(3);
  for (const { cause, reason } of failures) {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"json":'));
      },
      pull(controller) {
        controller.error(cause);
      },
    });
    fetch.mockResolvedValueOnce(
      new Response(body, { headers: { "content-type": "application/json" } }),
    );
    await expect(client.account.me()).rejects.toMatchObject({
      kind: "communication",
      reason,
      cause,
    });
  }
});

it("reads each RPC response once, without cloning it", async () => {
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
  );
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ json: { name: "Ada" } }));
  const clone = vi.spyOn(Response.prototype, "clone");
  await expect(client.account.me()).resolves.toStrictEqual({ name: "Ada" });
  expect(clone).not.toHaveBeenCalled();
});

it("checks bodiless failures by status: a status-0 redirect is malformed, an empty 503 a gateway failure", async () => {
  const client = createORPCClient<RouterContractClient<typeof orpcContract>>(
    new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
  );
  const fetch = vi.spyOn(globalThis, "fetch");
  const cases = [
    // RPCLink fetches with redirect: "manual", whose redirect answers with status 0 and no body.
    { response: Response.error(), reason: "malformed" },
    { response: new Response(null, { status: 503 }), reason: "gateway" },
  ];
  expect(cases).toHaveLength(2);
  for (const { response, reason } of cases) {
    expect(response.body).toBeNull();
    const arrayBuffer = vi.spyOn(response, "arrayBuffer");
    const clone = vi.spyOn(response, "clone");
    fetch.mockResolvedValueOnce(response);
    await expect(client.account.me()).rejects.toMatchObject({ kind: "communication", reason });
    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(clone).not.toHaveBeenCalled();
  }
});
