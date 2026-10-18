// @vitest-environment jsdom
import { hashKey, keepPreviousData, QueryClientProvider, skipToken } from "@tanstack/react-query";
import type {
  QueryFunction,
  QueryFunctionContext,
  UseQueryOptions,
  UseQueryResult,
} from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { removeCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getUserListQueryOptions, useGetUserList } from "#/lib/apis/user/get-user-list.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES, userSearchConfig } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { getEffectivePagination, usePaginatedQuery } from "./use-paginated-query.ts";

const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    priority: z.number(),
    status: z.enum(["queued", "ready"]),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true },
    priority: { valueType: VALUE_TYPES.NUMBER, search: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
  },
  defaultSort: "title",
  defaultPageSize: 50,
});
type Input = z.input<typeof DEFINITION.offsetInput>;
type Page = z.output<typeof DEFINITION.offsetOutput>;
type Key = readonly ["synthetic-list", z.output<typeof DEFINITION.offsetInput>];
const ACCOUNT: Parameters<typeof setCachedAccount>[1] = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Admin",
  email: "admin@example.test",
  locale: "en",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  permissions: [],
  preferences: DEFAULT_APPEARANCE,
};
const PAGE: Page = {
  items: [{ id: "record-1", title: "First", priority: 0, status: "ready" }],
  pagination: {
    page: 1,
    pageSize: 50,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
let root: Root | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Query keeps its real scheduler; drain notifications through React before observing hook state.
async function waitForQuery(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}

// Only the transport is controlled; React, Query, options and cancellation are real.
function createFixture() {
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const request =
    vi.fn<
      (
        input: z.output<typeof DEFINITION.offsetInput>,
        context: QueryFunctionContext<Key>,
      ) => Promise<Page>
    >();
  const meta = { source: "synthetic-offset-list" };
  // The factory alone normalizes inputs and constructs keys, just as a module's RPC factory does.
  function getQueryOptions(input: Input): UseQueryOptions<
    Page,
    TenonCommunicationException,
    Page,
    Key
  > & {
    queryFn: QueryFunction<Page, Key>;
  } {
    const normalized = DEFINITION.offsetInput.parse(input);
    return {
      queryKey: ["synthetic-list", normalized],
      queryFn: (context) => request(normalized, context),
      placeholderData: keepPreviousData,
      staleTime: 1_000,
      meta,
    };
  }
  let current: UseQueryResult<Page, TenonCommunicationException> | undefined;
  let currentEffective: Page["pagination"] | undefined;
  // Type assertions exercise the actual generic hook, not a substitute declaration.
  function Probe({ input }: { input: Input }) {
    const query = usePaginatedQuery(getQueryOptions, input);
    const effective = getEffectivePagination(getQueryOptions, input, query);
    expectTypeOf(query.data).toEqualTypeOf<Page | undefined>();
    expectTypeOf(query.error).toEqualTypeOf<TenonCommunicationException | null>();
    useEffect(() => {
      current = query;
      currentEffective = effective;
    }, [query, effective]);
    return null;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const mountedRoot = createRoot(container);
  root = mountedRoot;
  // Rerender the same observer to exercise cache-key transitions and native placeholder semantics.
  async function render(input: Input) {
    await act(async () => {
      mountedRoot.render(
        <QueryClientProvider client={queryClient}>
          <Probe input={input} />
        </QueryClientProvider>,
      );
    });
  }
  // Require a real committed hook result rather than silently reading an unmounted fixture.
  function result() {
    if (!current) {
      throw new Error("Expected a mounted paginated query");
    }
    return current;
  }
  // The committed render's judgement of its own result.
  function effective() {
    result();
    return currentEffective;
  }
  return { queryClient, request, getQueryOptions, meta, render, result, effective };
}

it("seeds the effective page before source success, preserving all original input and query context", async () => {
  const { queryClient, request, getQueryOptions, meta, render, result } = createFixture();
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValue(pending.promise);
  const input: Input = {
    page: 99,
    pageSize: 100,
    q: "First",
    sort: "-priority",
    filter: {
      combinator: "and",
      rules: [
        { field: "priority", operator: ">=", value: 0 },
        { field: "status", operator: "in", value: ["ready"] },
      ],
    },
  };
  const page = {
    ...PAGE,
    pagination: { ...PAGE.pagination, page: 3, total: 101, pageCount: 3, hasPreviousPage: true },
  };
  const sourceKey = getQueryOptions(input).queryKey;
  const effectiveKey = getQueryOptions({ ...input, page: 3, pageSize: 50 }).queryKey;
  const observed: unknown[] = [];
  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (
      event.type === "updated" &&
      event.query.queryHash === hashKey(sourceKey) &&
      event.action.type === "success"
    ) {
      observed.push(queryClient.getQueryData(effectiveKey));
    }
  });
  await render(input);
  expect(result().isPending).toBe(true);
  expect(result().data).toBeUndefined();
  const context = request.mock.calls[0]?.[1];
  expect(request).toHaveBeenCalledOnce();
  expect(context?.client).toBe(queryClient);
  expect(context?.queryKey).toStrictEqual(sourceKey);
  expect(context?.meta).toBe(meta);
  expect(context?.signal).toBeInstanceOf(AbortSignal);
  expect(context?.signal.aborted).toBe(false);
  await act(async () => pending.resolve(page));
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  expect(observed).toStrictEqual([page]);
  expect(queryClient.getQueryData(effectiveKey)).toBe(page);
  expect(queryClient.getQueryData(sourceKey)).toBe(page);
  expect(result().data).toBe(page);
  unsubscribe();
});

it("seeds a different effective size even when the page number stays the same", async () => {
  const { queryClient, request, getQueryOptions, render, result } = createFixture();
  const page = {
    ...PAGE,
    pagination: { ...PAGE.pagination, page: 2, total: 51, pageCount: 2, hasPreviousPage: true },
  };
  request.mockResolvedValue(page);
  await render({ page: 2, pageSize: 100 });
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  expect(queryClient.getQueryData(getQueryOptions({ page: 2, pageSize: 50 }).queryKey)).toBe(page);
});

it("skips same-key writes and shares normalized omitted and explicit defaults", async () => {
  const { queryClient, request, getQueryOptions, render, result } = createFixture();
  request.mockResolvedValue(PAGE);
  const write = vi.spyOn(queryClient, "setQueryData");
  await render({});
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  await render({ page: 1, pageSize: 50 });
  expect(getQueryOptions({}).queryKey).toStrictEqual(
    getQueryOptions({ page: 1, pageSize: 50 }).queryKey,
  );
  expect(request).toHaveBeenCalledOnce();
  expect(write).not.toHaveBeenCalled();
});

it("reuses the effective key without another read while explicit refresh and invalidation still fetch", async () => {
  const { queryClient, request, getQueryOptions, render, result } = createFixture();
  request.mockResolvedValue(PAGE);
  await render({ page: 99 });
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  await render({ page: 1 });
  expect(request).toHaveBeenCalledOnce();
  expect(result().data).toBe(PAGE);
  expect(result().isFetchedAfterMount).toBe(false);
  await act(async () => {
    await result().refetch();
  });
  await waitForQuery(() => expect(request).toHaveBeenCalledTimes(2));
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: getQueryOptions({}).queryKey });
  });
  await waitForQuery(() => expect(request).toHaveBeenCalledTimes(3));
});

it("consumes Query's signal even when the transport ignores it, preventing late seeding after unmount", async () => {
  const { queryClient, request, getQueryOptions, render } = createFixture();
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValue(pending.promise);
  await render({ page: 99 });
  await act(async () => root?.unmount());
  root = undefined;
  expect(request.mock.calls[0]?.[1].signal.aborted).toBe(true);
  await act(async () => pending.resolve(PAGE));
  await waitForQuery(() => {
    expect(queryClient.getQueryData(getQueryOptions({}).queryKey)).toBeUndefined();
    expect(queryClient.getQueryData(getQueryOptions({ page: 99 }).queryKey)).toBeUndefined();
  });
});

it("uses native pending placeholders, new-address errors without old rows and same-address refresh errors with data", async () => {
  const { request, render, result } = createFixture();
  request.mockResolvedValueOnce(PAGE);
  await render({});
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValueOnce(pending.promise);
  await render({ q: "Missing" });
  expect(result().isFetching).toBe(true);
  expect(result().isPlaceholderData).toBe(true);
  expect(result().data).toBe(PAGE);
  const error = new TenonCommunicationException("network");
  await act(async () => pending.reject(error));
  await waitForQuery(() => expect(result().isError).toBe(true));
  expect(result().data).toBeUndefined();
  expect(result().error).toBe(error);
  expect(request).toHaveBeenCalledTimes(2);
  await render({});
  expect(result().data).toBe(PAGE);
  request.mockRejectedValueOnce(error);
  await act(async () => {
    await result().refetch();
  });
  await waitForQuery(() => expect(result().isRefetchError).toBe(true));
  expect(result().data).toBe(PAGE);
  expect(result().error).toBe(error);
  expect(request).toHaveBeenCalledTimes(3);
});

const CORRECTED_PAGE: Page = {
  ...PAGE,
  pagination: { ...PAGE.pagination, page: 3, total: 101, pageCount: 3, hasPreviousPage: true },
};

it("judges a fresh successful page that differs from its request as effective", async () => {
  const { request, render, result, effective } = createFixture();
  request.mockResolvedValue(CORRECTED_PAGE);
  await render({ page: 99 });
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  expect(result().isFetchedAfterMount).toBe(true);
  expect(effective()).toBe(CORRECTED_PAGE.pagination);
});

it("judges a fresh page that matches its normalized request as not effective", async () => {
  const { request, render, result, effective } = createFixture();
  request.mockResolvedValue(PAGE);
  await render({ page: 1, pageSize: 50 });
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  expect(result().isFetchedAfterMount).toBe(true);
  expect(effective()).toBeUndefined();
});

it("judges placeholder rows from the previous address as not effective", async () => {
  const { request, render, result, effective } = createFixture();
  request.mockResolvedValueOnce(CORRECTED_PAGE);
  await render({ page: 99 });
  await waitForQuery(() => expect(result().isSuccess).toBe(true));
  request.mockReturnValueOnce(Promise.withResolvers<Page>().promise);
  await render({ page: 99, q: "Other" });
  expect(result().isPlaceholderData).toBe(true);
  expect(result().data).toBe(CORRECTED_PAGE);
  expect(effective()).toBeUndefined();
});

it("judges a result as not effective while its own refresh is in flight", async () => {
  const { request, render, result, effective } = createFixture();
  request.mockResolvedValueOnce(CORRECTED_PAGE);
  await render({ page: 99 });
  await waitForQuery(() => expect(effective()).toBe(CORRECTED_PAGE.pagination));
  request.mockReturnValueOnce(Promise.withResolvers<Page>().promise);
  await act(async () => {
    void result().refetch();
  });
  await waitForQuery(() => expect(result().isFetching).toBe(true));
  expect(result().isPlaceholderData).toBe(false);
  expect(effective()).toBeUndefined();
});

it("judges data cached before this observer as not effective until it reads again", async () => {
  const { queryClient, request, getQueryOptions, render, result, effective } = createFixture();
  queryClient.setQueryData(getQueryOptions({ page: 99 }).queryKey, CORRECTED_PAGE);
  await render({ page: 99 });
  expect(result().isSuccess).toBe(true);
  expect(result().isFetching).toBe(false);
  expect(result().isFetchedAfterMount).toBe(false);
  expect(request).not.toHaveBeenCalled();
  expect(effective()).toBeUndefined();
});

it("judges cursor requests and pages as never effective", () => {
  const cursorPage = userSearchConfig.cursorOutput.parse({
    items: [],
    pagination: {
      pageSize: 20,
      hasNextPage: false,
      hasPreviousPage: true,
      startCursor: null,
      endCursor: null,
    },
  });
  const fresh = {
    isSuccess: true,
    isPlaceholderData: false,
    isFetching: false,
    isFetchedAfterMount: true,
  };
  expect(
    getEffectivePagination(
      getUserListQueryOptions,
      { pagination: "cursor", after: "anchor" },
      { ...fresh, data: cursorPage },
    ),
  ).toBeUndefined();
  const offsetPage = userSearchConfig.offsetOutput.parse({
    items: [],
    pagination: { ...PAGE.pagination, page: 2, pageSize: 20 },
  });
  expect(
    getEffectivePagination(
      getUserListQueryOptions,
      { pagination: "cursor" },
      { ...fresh, data: offsetPage },
    ),
  ).toBeUndefined();
  expect(
    getEffectivePagination(getUserListQueryOptions, { page: 9 }, { ...fresh, data: offsetPage }),
  ).toBe(offsetPage.pagination);
});

it("requires callable options factories and declared wire input fields at compile time", () => {
  const { getQueryOptions } = createFixture();
  // These calls are compiler probes only; invalid inputs never mount or issue requests.
  function useInvalidQueries() {
    // @ts-expect-error The options factory must supply a callable query function.
    usePaginatedQuery((_input: Input) => ({ queryKey: ["missing"] }), {});
    // @ts-expect-error A skip token cannot be wrapped and called on request completion.
    usePaginatedQuery((_input: Input) => ({ queryKey: ["skipped"], queryFn: skipToken }), {});
    // @ts-expect-error Flat fields are not independent API request predicates.
    usePaginatedQuery(getQueryOptions, { status: "deleted" });
  }
  expectTypeOf(useInvalidQueries).toBeFunction();
});

const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
const OTHER_ROLE_ID = "019a17e4-3c4b-7000-8000-000000000011";
const USER_REQUEST_CASES = [
  { name: "offset successful completion", signOut: false, pagination: "offset", roles: undefined },
  {
    name: "offset sign-out during the request",
    signOut: true,
    pagination: "offset",
    roles: undefined,
  },
  { name: "cursor successful completion", signOut: false, pagination: "cursor", roles: undefined },
  {
    name: "cursor sign-out during the request",
    signOut: true,
    pagination: "cursor",
    roles: undefined,
  },
  {
    name: "role-scoped offset successful completion",
    signOut: false,
    pagination: "offset",
    roles: ROLE_ID,
  },
  {
    name: "role-scoped offset sign-out during the request",
    signOut: true,
    pagination: "offset",
    roles: ROLE_ID,
  },
  {
    name: "role-scoped cursor successful completion",
    signOut: false,
    pagination: "cursor",
    roles: ROLE_ID,
  },
  {
    name: "role-scoped cursor sign-out during the request",
    signOut: true,
    pagination: "cursor",
    roles: ROLE_ID,
  },
] as const;
it.each(USER_REQUEST_CASES)(
  "uses the real Users hook and native RPC adapter for $name",
  async ({ signOut, pagination, roles }) => {
    expect(USER_REQUEST_CASES).toHaveLength(8);
    const { queryClient } = createFixture();
    setCachedAccount(queryClient, ACCOUNT);
    const scope = roles === undefined ? {} : { roles };
    const input =
      pagination === "cursor"
        ? { pagination: "cursor" as const, after: "anchor", ...scope }
        : { page: 99, ...scope };
    const sourceOptions = getUserListQueryOptions(input);
    const capture = vi.fn<(query: ReturnType<typeof useGetUserList>) => void>();
    // Observe the public module hook after commit, retaining its actual transport and cache ownership.
    function UserProbe() {
      const query = useGetUserList(input);
      useEffect(() => capture(query), [query]);
      return null;
    }
    const page =
      pagination === "cursor"
        ? userSearchConfig.cursorOutput.parse({
            items: [],
            pagination: {
              pageSize: 20,
              hasNextPage: false,
              hasPreviousPage: true,
              startCursor: null,
              endCursor: null,
            },
          })
        : userSearchConfig.offsetOutput.parse({
            items: [],
            pagination: { ...PAGE.pagination, pageSize: 20, total: 0, pageCount: 0 },
          });
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    await act(async () => {
      root?.render(
        <QueryClientProvider client={queryClient}>
          <UserProbe />
        </QueryClientProvider>,
      );
    });
    await waitForQuery(() => expect(fetch).toHaveBeenCalledOnce());
    expect(capture.mock.lastCall?.[0].isFetching).toBe(true);
    const call = fetch.mock.calls[0];
    const request = call?.[0];
    const signal = call?.[1]?.signal ?? (request instanceof Request ? request.signal : undefined);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
    if (signOut) {
      // The real authentication boundary removes User queries; Query.destroy aborts their in-flight signal.
      await act(async () => removeCachedAccount(queryClient));
    }
    expect(signal?.aborted).toBe(signOut);
    expect(
      queryClient.getQueryCache().find({ queryKey: sourceOptions.queryKey })?.state.fetchStatus,
    ).toBe(signOut ? undefined : "fetching");
    await act(async () => pending.resolve(Response.json({ json: page })));
    await waitForQuery(() => expect(capture.mock.lastCall?.[0].isSuccess).toBe(!signOut));
    expect(queryClient.getQueryData(sourceOptions.queryKey)).toStrictEqual(
      signOut ? undefined : page,
    );
    expect(queryClient.getQueryData(getUserListQueryOptions(scope).queryKey)).toStrictEqual(
      signOut || pagination === "cursor" ? undefined : page,
    );
    expect(
      queryClient.getQueryData(getUserListQueryOptions({ pagination: "cursor" }).queryKey),
    ).toBeUndefined();
    expect(Boolean(queryClient.getQueryCache().find({ queryKey: sourceOptions.queryKey }))).toBe(
      !signOut,
    );
    const body = call?.[1]?.body;
    if (typeof body !== "string") {
      throw new Error("Expected the real SDK serialized request body");
    }
    expect(JSON.parse(body)).toStrictEqual({ json: userSearchConfig.input.parse(input) });
    expect(JSON.parse(body).json.roles).toBe(roles);
    expect(queryClient.getQueryData(getUserListQueryOptions({}).queryKey)).toStrictEqual(
      roles === undefined && !signOut && pagination === "offset" ? page : undefined,
    );
    expect(
      queryClient.getQueryData(getUserListQueryOptions({ roles: OTHER_ROLE_ID }).queryKey),
    ).toBeUndefined();
    expect(fetch).toHaveBeenCalledOnce();
  },
);
