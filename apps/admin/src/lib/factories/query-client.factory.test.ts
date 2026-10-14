import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { expect, it, vi } from "vite-plus/test";

import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { createQueryClient } from "./query-client.factory.ts";

it("preserves successful data on a failed background read and does not retry automatically", async () => {
  const onAuthError = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
  const client = createQueryClient({ onAuthError });
  const data = { title: "Saved account" };
  const error = new TenonCommunicationException("network");
  const queryFn = vi
    .fn<() => Promise<typeof data>>()
    .mockResolvedValueOnce(data)
    .mockRejectedValueOnce(error);
  const observer = new QueryObserver(client, { queryKey: ["background-read"], queryFn });
  const unsubscribe = observer.subscribe(() => {});
  await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe(data));
  await observer.refetch();
  expect(observer.getCurrentResult()).toMatchObject({ data, error, isError: true });
  expect(queryFn).toHaveBeenCalledTimes(2);
  expect(onAuthError).not.toHaveBeenCalled();
  unsubscribe();
  client.clear();
});

it("keeps local select and completion failures local, and never retries a completed mutation", async () => {
  const onAuthError = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
  const client = createQueryClient({ onAuthError });
  const localError = new TypeError("local view failure");
  const observer = new QueryObserver(client, {
    queryKey: ["local-select"],
    queryFn: async () => ({ saved: true }),
    select: () => {
      throw localError;
    },
  });
  await observer.refetch();
  expect(observer.getCurrentResult().error).toBe(localError);
  const mutationFn = vi.fn<() => Promise<{ saved: boolean }>>(async () => ({ saved: true }));
  const onSuccess = vi.fn<() => Promise<void>>(async () => {
    throw localError;
  });
  const mutation = new MutationObserver(client, { mutationFn, onSuccess });
  await expect(mutation.mutate()).rejects.toBe(localError);
  expect(mutation.getCurrentResult().error).toBe(localError);
  expect(mutationFn).toHaveBeenCalledOnce();
  expect(onSuccess).toHaveBeenCalledWith({ saved: true }, undefined, undefined, expect.anything());
  expect(onAuthError).not.toHaveBeenCalled();
  client.clear();
});

it("reserves central recovery for business session failures", async () => {
  const onAuthError = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
  const client = createQueryClient({ onAuthError });
  const definitions = [
    TENON_ERRORS.INVALID_EMAIL_OR_PASSWORD,
    TENON_ERRORS.UNAUTHORIZED,
    TENON_ERRORS.ACCOUNT_DISABLED,
  ];
  expect(definitions).toHaveLength(3);
  for (const definition of definitions) {
    const error = new TenonRemoteException(definition);
    await expect(
      new MutationObserver(client, {
        mutationFn: async () => {
          throw error;
        },
      }).mutate(),
    ).rejects.toBe(error);
  }
  expect(onAuthError.mock.calls).toStrictEqual([
    ["UNAUTHORIZED", undefined],
    ["ACCOUNT_DISABLED", undefined],
  ]);
  client.clear();
});

it("names the failing query so recovery can refetch it after verifying the session", async () => {
  const onAuthError = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
  const client = createQueryClient({ onAuthError });
  const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);
  await expect(
    client.query({
      queryKey: ["stale-read", { page: 2 }],
      queryFn: async () => {
        throw error;
      },
    }),
  ).rejects.toBe(error);
  expect(onAuthError.mock.calls).toStrictEqual([["UNAUTHORIZED", ["stale-read", { page: 2 }]]]);
  client.clear();
});

it("leaves session failures of a mutation that opts out to its own page", async () => {
  const onAuthError = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
  const client = createQueryClient({ onAuthError });
  const error = new TenonRemoteException(TENON_ERRORS.ACCOUNT_DISABLED);
  await expect(
    new MutationObserver(client, {
      mutationFn: async () => {
        throw error;
      },
      meta: { sessionRecovery: false },
    }).mutate(),
  ).rejects.toBe(error);
  expect(onAuthError).not.toHaveBeenCalled();
  client.clear();
});
