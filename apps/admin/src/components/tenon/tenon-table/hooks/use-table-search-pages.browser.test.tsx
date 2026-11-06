import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  cleanupTable,
  FIRST_PAGE,
  FOREIGN,
  getRecordListQueryOptions,
  href,
  renderTable,
  request,
  resetRequests,
} from "#test/table-search.tsx";
import type { Page } from "#test/table-search.tsx";

beforeEach(() => {
  resetRequests();
});
afterEach(() => {
  cleanupTable();
});

it("corrects page 99 with one read, preserves foreign URL values and reuses seeded data", async () => {
  request.mockResolvedValueOnce(FIRST_PAGE);
  const { table, router, navigate } = await renderTable({
    initialHref: href({ ...FOREIGN, page: 99 }),
  });
  await expect.poll(() => ({ ...router.state.location.search })).toStrictEqual(FOREIGN);
  await expect.poll(() => table().input.page).toBe(1);
  expect(request).toHaveBeenCalledOnce();
  expect(table().query.data).toBe(FIRST_PAGE);
  expect(table().query.isFetchedAfterMount).toBe(false);
  expect(router.state.location.hash).toBe("details");
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ replace: true }));
});

it("corrects one successful page-99 request under StrictMode after the aborted rehearsal", async () => {
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValue(pending.promise);
  const { table } = await renderTable({
    strict: true,
    initialHref: href({ ...FOREIGN, page: 99 }),
  });
  await expect
    .poll(() => request.mock.calls.filter(([, context]) => context.signal.aborted))
    .toHaveLength(1);
  expect(request.mock.calls.filter(([, context]) => !context.signal.aborted)).toHaveLength(1);
  pending.resolve(FIRST_PAGE);
  await expect.poll(() => table().input.page).toBe(1);
  expect(request).toHaveBeenCalledTimes(2);
  expect(table().query.isFetchedAfterMount).toBe(false);
});

it.each([false, true])(
  "corrects memory page 99 with one read and reuses seeded data without a URL write (strict=%s)",
  async (strict) => {
    // Keep the seeded page inside the real one-second freshness window even under concurrent test load.
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const { table, history, navigate } = await renderTable({
      memory: true,
      strict,
      initialHref: href(FOREIGN),
    });
    await expect.poll(() => table().query.isSuccess).toBe(true);
    const initialReads = request.mock.calls.length;
    const originalHref = history.location.href;
    request.mockResolvedValueOnce(FIRST_PAGE);
    void table().setSearch({ page: 99 });
    await expect.poll(() => request.mock.calls.length).toBe(initialReads + 1);
    await expect.poll(() => table().input.page).toBe(1);
    expect(table().search).toStrictEqual({});
    expect(request).toHaveBeenCalledTimes(initialReads + 1);
    // The seed shares structure with the page read at mount, so compare its value rather than identity.
    expect(table().query.data).toStrictEqual(FIRST_PAGE);
    expect(table().query.isFetchedAfterMount).toBe(false);
    expect(history.location.href).toBe(originalHref);
    expect(navigate).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "settles a judged size outside the list's page-size options without a write (memory=%s)",
  async (memory) => {
    request.mockResolvedValueOnce({
      items: [],
      pagination: { ...FIRST_PAGE.pagination, pageSize: 10 },
    });
    const { table, history, navigate } = await renderTable({ memory, initialHref: href(FOREIGN) });
    const originalHref = history.location.href;
    await expect.poll(() => table().query.isSuccess).toBe(true);
    expect(table().query.data?.pagination.pageSize).toBe(10);
    expect(table().search).toStrictEqual({});
    expect(request).toHaveBeenCalledOnce();
    expect(history.location.href).toBe(originalHref);
    expect(navigate).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "aborted A cannot correct newer B or seed its effective key (memory=%s)",
  async (memory) => {
    const { table, queryClient } = await renderTable({ memory, initialHref: href(FOREIGN) });
    await expect.poll(() => table().query.isSuccess).toBe(true);
    const first = Promise.withResolvers<Page>();
    const second = Promise.withResolvers<Page>();
    request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    void table().replaceSearch({ q: "A", page: 99 });
    await expect.poll(() => request.mock.calls.length).toBe(2);
    void table().replaceSearch({ q: "B", page: 3 });
    await expect.poll(() => request.mock.calls.length).toBe(3);
    expect(request.mock.calls[1]?.[1].signal.aborted).toBe(true);
    await expect.poll(() => table().input.page).toBe(3);
    second.resolve({
      ...FIRST_PAGE,
      pagination: {
        ...FIRST_PAGE.pagination,
        page: 3,
        total: 101,
        pageCount: 3,
        hasPreviousPage: true,
      },
    });
    await expect.poll(() => table().query.data?.pagination.page).toBe(3);
    first.resolve(FIRST_PAGE);
    await first.promise;
    // A later read of B renders after A has settled, so a correction from A would have landed.
    void table().query.refetch();
    await expect.poll(() => table().query.data?.pagination.total).toBe(150);
    expect(table().input).toMatchObject({ q: "B", page: 3 });
    expect(
      queryClient.getQueryData(getRecordListQueryOptions({ q: "A" }).queryKey),
    ).toBeUndefined();
  },
);

it("ignores unobserved cached source data until a fresh read completes", async () => {
  const { table, queryClient } = await renderTable({ initialHref: href(FOREIGN) });
  await expect.poll(() => table().query.isSuccess).toBe(true);
  queryClient.setQueryData(getRecordListQueryOptions({ page: 99 }).queryKey, FIRST_PAGE);
  await table().setSearch({ page: 99 });
  await expect.poll(() => table().input.page).toBe(99);
  expect(table().query.isFetchedAfterMount).toBe(false);
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValueOnce(pending.promise);
  const refresh = table().query.refetch();
  await expect.poll(() => table().query.isFetching).toBe(true);
  expect(table().input.page).toBe(99);
  pending.resolve(FIRST_PAGE);
  await refresh;
  await expect.poll(() => table().input.page).toBe(1);
  expect(request).toHaveBeenCalledTimes(2);
});

const DELETION_CASES = [
  { memory: false, strict: false },
  { memory: true, strict: false },
  { memory: false, strict: true },
  { memory: true, strict: true },
];
it.each(DELETION_CASES)(
  "corrects final-page deletion with one invalidation read (memory=$memory, strict=$strict)",
  async ({ memory, strict }) => {
    expect(DELETION_CASES).toHaveLength(4);
    // Keep the correction inside the real one-second freshness window even under concurrent test load.
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const { table, queryClient } = await renderTable({
      memory,
      strict,
      initialHref: href(FOREIGN),
    });
    await expect.poll(() => table().query.isSuccess).toBe(true);
    const initialReads = request.mock.calls.length;
    void table().setSearch({ page: 2 });
    await expect.poll(() => table().query.data?.pagination.page).toBe(2);
    request.mockResolvedValue(FIRST_PAGE);
    await queryClient.invalidateQueries({ queryKey: ["records"] });
    await expect.poll(() => table().input.page).toBe(1);
    expect(table().search).not.toHaveProperty("page");
    expect(request).toHaveBeenCalledTimes(initialReads + 2);
    await table().query.refetch();
    expect(request).toHaveBeenCalledTimes(initialReads + 3);
  },
);
