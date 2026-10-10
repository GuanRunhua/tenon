// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";

import { getRoleListQueryOptions, useGetRoleList } from "./get-role-list.api.ts";
const PAGE = {
  items: [],
  pagination: {
    page: 3,
    pageSize: 20,
    total: 45,
    pageCount: 3,
    hasNextPage: false,
    hasPreviousPage: true,
  },
};
let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// The mounted hook owns signal consumption and correction seeding, beyond raw fetchQuery.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  function Probe() {
    const [page, setPage] = useState(99);
    const query = useGetRoleList({ page, q: "role" });
    return (
      <>
        <output>{query.data?.pagination.page}</output>
        <button type="button" onClick={() => setPage(3)}>
          Correct address
        </button>
      </>
    );
  }
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
}
it("seeds effective offset data once and reuses it at the corrected address", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json({ json: PAGE }));
  await mount();
  await vi.waitFor(() => expect(document.querySelector("output")?.textContent).toBe("3"));
  expect(
    cache?.getQueryData(getRoleListQueryOptions({ page: 3, q: "role" }).queryKey),
  ).toStrictEqual(PAGE);
  await act(async () => document.querySelector("button")?.click());
  expect(fetch).toHaveBeenCalledOnce();
});
it("late private hook completion seeds no original or effective page after authentication removal", async () => {
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  await mount();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  if (!cache) {
    throw new Error("Expected Query client");
  }
  await act(async () => removeCachedAccount(cache));
  await act(async () => pending.resolve(Response.json({ json: PAGE })));
  expect(
    cache.getQueryData(getRoleListQueryOptions({ page: 99, q: "role" }).queryKey),
  ).toBeUndefined();
  expect(
    cache.getQueryData(getRoleListQueryOptions({ page: 3, q: "role" }).queryKey),
  ).toBeUndefined();
});
