import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { auditLogSearchConfig } from "@tenon/contracts";

import { getAuditLogListQueryOptions, useGetAuditLogList } from "./get-audit-log-list.api.ts";

type Page = z.output<typeof auditLogSearchConfig.cursorOutput>;
const ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000001";
const OTHER_ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000002";
const TARGET_ID = "019a17e4-3c4b-7000-8000-000000000010";
const OTHER_TARGET_ID = "019a17e4-3c4b-7000-8000-000000000011";
const PAGE: Page = {
  items: [
    {
      id: "019a17e4-3c4b-7000-8000-000000000020",
      occurredAt: "2026-10-11T00:00:00Z",
      action: "user.disable",
      targetType: "user",
      targetId: TARGET_ID,
      target: { type: "user", name: "Ada", email: "ada@example.test", deleted: false },
      outcome: "success",
      errorCode: null,
      actorId: ACTOR_ID,
      actorName: "Grace",
      actorEmail: "grace@example.test",
      actorDeleted: false,
      requestId: "request-1",
      ipAddress: null,
      userAgent: null,
      details: { changes: { status: { from: "active", to: "disabled" } } },
      references: { users: [], roles: [] },
    },
  ],
  pagination: {
    pageSize: 20,
    hasNextPage: true,
    hasPreviousPage: false,
    startCursor: "start",
    endCursor: "end",
  },
};
const OFFSET_PAGE = {
  items: [],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 0,
    pageCount: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
afterEach(() => vi.restoreAllMocks());

it("supplies cursor-only checked options and hook result types", () => {
  const options = getAuditLogListQueryOptions({ pagination: "cursor" });
  type Key = typeof options.queryKey;
  expectTypeOf(options).toExtend<
    UseQueryOptions<Page, TenonClientError, Page, Key> & { queryFn: QueryFunction<Page, Key> }
  >();
  expectTypeOf(options.queryFn).returns.resolves.toEqualTypeOf<Page>();
  expectTypeOf(options.queryFn).returns.resolves.not.toBeAny();
  expectTypeOf(options.queryFn).parameter(0).toHaveProperty("signal").toEqualTypeOf<AbortSignal>();
  expectTypeOf(options.queryFn).parameter(0).toHaveProperty("client").toEqualTypeOf<QueryClient>();
  expectTypeOf(getAuditLogListQueryOptions)
    .parameter(0)
    .toHaveProperty("pagination")
    .toEqualTypeOf<"cursor">();
  const useList = (input: z.input<typeof auditLogSearchConfig.cursorInput>) =>
    useGetAuditLogList(input);
  expectTypeOf(useList).returns.toEqualTypeOf<UseQueryResult<Page, TenonClientError>>();
});

it("normalizes defaults into the generated key and keeps first, next and previous distinct", () => {
  const first = getAuditLogListQueryOptions({ pagination: "cursor" });
  expect(first.queryKey).toStrictEqual(
    getAuditLogListQueryOptions({ pagination: "cursor", pageSize: 20, sort: "-occurredAt" })
      .queryKey,
  );
  expect(first.queryKey).toStrictEqual(
    orpcQuery.auditLog.list.queryKey({
      input: auditLogSearchConfig.cursorInput.parse({ pagination: "cursor" }),
    }),
  );
  const after = getAuditLogListQueryOptions({ pagination: "cursor", after: "position" });
  const before = getAuditLogListQueryOptions({ pagination: "cursor", before: "position" });
  expect(after.queryKey).not.toStrictEqual(first.queryKey);
  expect(before.queryKey).not.toStrictEqual(after.queryKey);
});

it("sends the target scope and actor reference filter and keys each scope separately", async () => {
  const input: z.input<typeof auditLogSearchConfig.cursorInput> = {
    pagination: "cursor",
    targetId: TARGET_ID,
    filter: {
      combinator: "and",
      rules: [{ field: "actorId", operator: "notIn", value: [ACTOR_ID, OTHER_ACTOR_ID] }],
    },
  };
  const options = getAuditLogListQueryOptions(input);
  expect(options.queryKey).not.toStrictEqual(
    getAuditLogListQueryOptions({ ...input, targetId: OTHER_TARGET_ID }).queryKey,
  );
  expect(options.queryKey).not.toStrictEqual(
    getAuditLogListQueryOptions({ pagination: "cursor", filter: input.filter }).queryKey,
  );
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: PAGE }));
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await expect(cache.fetchQuery(options)).resolves.toStrictEqual(PAGE);
  const body = fetch.mock.calls[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected the native SDK serialized request body");
  }
  expect(JSON.parse(body)).toStrictEqual({ json: auditLogSearchConfig.cursorInput.parse(input) });
  expect(JSON.parse(body).json.targetId).toBe(TARGET_ID);
  cache.clear();
});

it("rejects invalid scopes and reference values before creating or fetching an address", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  expect(() =>
    getAuditLogListQueryOptions({ pagination: "cursor", targetId: "not-a-target" }),
  ).toThrow(/UUID/);
  expect(() =>
    getAuditLogListQueryOptions({
      pagination: "cursor",
      filter: {
        combinator: "and",
        rules: [{ field: "actorId", operator: "in", value: ["not-an-actor"] }],
      },
    }),
  ).toThrow(/UUID/);
  expect(fetch).not.toHaveBeenCalled();
});

it("rejects an offset-shaped response at the native SDK Query boundary", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: OFFSET_PAGE }));
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const options = getAuditLogListQueryOptions({ pagination: "cursor" });
  await expect(cache.fetchQuery(options)).rejects.toMatchObject({ name: "ZodError" });
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  expect(fetch).toHaveBeenCalledOnce();
  cache.clear();
});

it("does not lend another address's cached rows to a failed request", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: PAGE }))
    .mockRejectedValueOnce(new TypeError("offline"));
  const observer = new QueryObserver(cache, getAuditLogListQueryOptions({ pagination: "cursor" }));
  const unsubscribe = observer.subscribe(() => {});
  await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
  observer.setOptions(getAuditLogListQueryOptions({ pagination: "cursor", after: "end" }));
  await vi.waitFor(() => expect(observer.getCurrentResult().isError).toBe(true));
  expect(observer.getCurrentResult().data).toBeUndefined();
  unsubscribe();
  cache.clear();
});

it("retires every private record address at an authentication boundary and keeps public data", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const options = getAuditLogListQueryOptions({ pagination: "cursor", targetId: TARGET_ID });
  const result = cache.fetchQuery(options).catch((error: unknown) => error);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const anchored = getAuditLogListQueryOptions({ pagination: "cursor", after: "position" });
  cache.setQueryData(anchored.queryKey, PAGE);
  cache.setQueryData(["public"], true);
  removeCachedAccount(cache);
  pending.resolve(Response.json({ json: PAGE }));
  await result;
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  expect(cache.getQueryData(anchored.queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public"])).toBe(true);
  cache.clear();
});
