import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { renderHook } from "vitest-browser-react";

import { clearSessionState } from "#/lib/apis/account/me.api.ts";
import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { roleSearchConfig } from "@tenon/contracts";

import { getRoleListQueryOptions } from "./get-role-list.api.ts";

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
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

afterEach(() => {
  queryClient.clear();
});

function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

// The mounted hook owns signal consumption and correction seeding, beyond raw fetchQuery. Its
// caller asks for page 99 and later moves to the page the reply names.
function renderRoleList() {
  const useRoleList = (page: number) =>
    usePaginatedQuery(getRoleListQueryOptions, { page, q: "role" });
  return renderHook<{ page: number }, ReturnType<typeof useRoleList>>(
    (props) => useRoleList(props?.page ?? 99),
    { initialProps: { page: 99 }, wrapper: Providers },
  );
}

it("seeds effective offset data once and reuses it at the corrected address", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json({ json: PAGE }));
  const { result, rerender } = await renderRoleList();
  await expect.poll(() => result.current.data?.pagination.page).toBe(3);
  expect(
    queryClient.getQueryData(getRoleListQueryOptions({ page: 3, q: "role" }).queryKey),
  ).toStrictEqual(PAGE);
  await rerender({ page: 3 });
  expect(result.current.data).toStrictEqual(PAGE);
  expect(fetch).toHaveBeenCalledOnce();
});

it("late private hook completion seeds no original or effective page after authentication removal", async () => {
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  // Validating the reply is the read's last step before seeding, so once it has run the late
  // completion has finished.
  const validate = vi.spyOn(roleSearchConfig.offsetOutput, "parse");
  await renderRoleList();
  await expect.poll(() => fetch).toHaveBeenCalledOnce();
  clearSessionState(queryClient);
  pending.resolve(Response.json({ json: PAGE }));
  await expect.poll(() => validate).toHaveBeenCalledOnce();
  expect(
    queryClient.getQueryData(getRoleListQueryOptions({ page: 99, q: "role" }).queryKey),
  ).toBeUndefined();
  expect(
    queryClient.getQueryData(getRoleListQueryOptions({ page: 3, q: "role" }).queryKey),
  ).toBeUndefined();
});
