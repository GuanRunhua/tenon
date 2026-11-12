import { QueryClient } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { emailMessageSearchConfig } from "@tenon/contracts";

import {
  getEmailMessageListQueryOptions,
  useGetEmailMessageList,
} from "./get-email-message-list.api.ts";

type Input = z.input<typeof emailMessageSearchConfig.cursorInput>;
type Page = z.output<typeof emailMessageSearchConfig.cursorOutput>;
const PAGE: Page = {
  items: [
    {
      id: "019a17e4-3c4b-7000-8000-000000000031",
      createdAt: "2026-11-10T08:30:15Z",
      finishedAt: "2026-11-10T08:30:16Z",
      recipient: "ada@example.test",
      userId: "019a17e4-3c4b-7000-8000-00000000a0a1",
      userName: "Ada",
      userDeleted: false,
      templateKey: "user.welcome",
      templateContentHash: "0123456789abcdef",
      locale: "en",
      status: "delivered",
      sendStatus: "sent",
      failureKind: null,
      failureCode: null,
      attempts: 1,
      providerMessageId: "resend-email-1",
      requestId: "request-welcome",
      commitHash: "abc1234",
      idempotencyKey: "email/019a17e4-3c4b-7000-8000-000000000031",
      events: [
        {
          type: "delivered",
          occurredAt: "2026-11-10T08:30:20Z",
          reasonType: null,
          reasonSubType: null,
          reason: null,
        },
      ],
    },
  ],
  pagination: {
    pageSize: 20,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: "start",
    endCursor: "end",
  },
};
afterEach(() => vi.restoreAllMocks());

it("sends the normalized cursor input to the delivery-log procedure and returns its checked page", async () => {
  const input: Input = { pagination: "cursor", q: "ada" };
  const options = getEmailMessageListQueryOptions(input);
  const normalized = emailMessageSearchConfig.cursorInput.parse(input);
  expect(normalized).toStrictEqual({ ...input, pageSize: 20, sort: "-createdAt" });
  expect(options.queryKey).toStrictEqual(
    orpcQuery.email.listMessages.queryKey({ input: normalized }),
  );
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: PAGE }));
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await expect(cache.query(options)).resolves.toStrictEqual(PAGE);
  const body = fetch.mock.calls[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected the native SDK serialized request body");
  }
  expect(JSON.parse(body)).toStrictEqual({ json: normalized });
  const useList = (hookInput: Input) => useGetEmailMessageList(hookInput);
  expectTypeOf(useList).returns.toEqualTypeOf<UseQueryResult<Page, TenonClientError>>();
  cache.clear();
});

it("rejects an offset-shaped response at the native SDK Query boundary", async () => {
  const offsetPage = {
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
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: offsetPage }));
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const options = getEmailMessageListQueryOptions({ pagination: "cursor" });
  await expect(cache.query(options)).rejects.toMatchObject({ name: "ZodError" });
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  cache.clear();
});

it("retires every delivery-log address at an authentication boundary and keeps public data", () => {
  const cache = new QueryClient();
  const first = getEmailMessageListQueryOptions({ pagination: "cursor" });
  const anchored = getEmailMessageListQueryOptions({ pagination: "cursor", after: "position" });
  cache.setQueryData(first.queryKey, PAGE);
  cache.setQueryData(anchored.queryKey, PAGE);
  cache.setQueryData(["public"], true);
  removeCachedAccount(cache);
  expect(cache.getQueryData(first.queryKey)).toBeUndefined();
  expect(cache.getQueryData(anchored.queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public"])).toBe(true);
  cache.clear();
});
