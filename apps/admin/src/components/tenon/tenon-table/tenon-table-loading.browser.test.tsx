import { RiWifiOffLine } from "@remixicon/react";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import {
  cleanupCard,
  COLUMN_HELPER,
  COLUMNS,
  DEFINITION,
  EMPTY_PAGE,
  mountCard,
  PAGE,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";
import type { Page, Query } from "#test/tenon-table.tsx";
import { TenonCommunicationException } from "@tenon/exceptions";

import { defineTableConfig } from "./factories/table-config.factory.ts";
import { useTableRowFeedback } from "./hooks/use-table-actions-context.ts";
import { useTableSearch } from "./hooks/use-table-search.ts";
import { TenonTable } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

const group = page.getByRole("group", { name: "Records" });
const firstRecord = page.getByText("First record", { exact: true });
const refreshButton = page.getByRole("button", { name: "Refresh", exact: true });
const clearFilters = page.getByRole("button", { name: "Clear filters", exact: true });
// Skeletons, their aria-hidden body and the progress bar are hidden from assistive technology, so
// no locator reaches them.
function skeletons() {
  return document.querySelectorAll('[data-slot="skeleton"]');
}
function progress() {
  return document.querySelector<HTMLElement>('[data-slot="table-progress"]');
}
// The group's live loading status is its one `output`.
function status() {
  return group.element().querySelector(":scope > output")?.textContent;
}
// A CSS animation's timing is the effect its delay variable or motion classes have.
function animation(element: Element | null | undefined, name: string) {
  return element
    ?.getAnimations({ subtree: true })
    .find((entry) => entry instanceof CSSAnimation && entry.animationName === name);
}
async function emulateMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}

it("keeps first-load pending distinct from an empty response", async () => {
  const pending = Promise.withResolvers<Page>();
  const fixture = await mountCard({ response: pending.promise });
  expect(fixture.result().query.isPending).toBe(true);
  await expect
    .element(page.getByRole("button", { name: "Filter Status", exact: true }))
    .toBeInTheDocument();
  await expect.element(page.getByText(/Total:/)).not.toBeInTheDocument();
  await expect.element(page.getByText("No records yet")).not.toBeInTheDocument();
  expect(status()).toMatch(/Loading/);
  expect(table().querySelectorAll('tbody [data-slot="skeleton"]')).toHaveLength(10);
  expect(table().querySelectorAll("tbody tr")).toHaveLength(5);
  expect(table().querySelector("tbody")?.getAttribute("aria-hidden")).toBe("true");
  expect(progress()).toBeNull();
  expect(document.querySelector("[data-row-action-id]")).toBeNull();
  pending.resolve(EMPTY_PAGE);
  await expect.element(page.getByText("No records yet")).toBeVisible();
  expect(skeletons()).toHaveLength(0);
  expect(progress()).toBeNull();
});

it("forwards an explicit zero delay through the public table for skeletons and retained-row refresh", async () => {
  const pending = Promise.withResolvers<Page>();
  const fixture = await mountCard({ response: pending.promise, loadingDelayMs: 0 });
  await expect
    .poll(() => animation(table().querySelector("tbody"), "loading-reveal"))
    .toBeDefined();
  expect(
    animation(table().querySelector("tbody"), "loading-reveal")?.effect?.getTiming().delay,
  ).toBe(0);
  expect(progress()).toBeNull();
  pending.resolve(PAGE);
  await expect.element(firstRecord).toBeVisible();
  const refresh = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(refresh.promise);
  // Motion allowed, so the busy Refresh icon's spin is observable.
  await emulateMotion("no-preference");
  try {
    const button = refreshButton.element();
    await userEvent.click(refreshButton);
    await expect.poll(() => fixture.result().query.isFetching).toBe(true);
    expect(button).toBeDisabled();
    await expect.poll(() => animation(button, "spin")).toBeDefined();
    await emulateMotion("reduce");
    await expect.poll(() => animation(button, "spin")).toBeUndefined();
    expect(animation(progress(), "loading-reveal")?.effect?.getTiming().delay).toBe(0);
    expect(skeletons()).toHaveLength(0);
    expect(group.element().querySelectorAll("output")).toHaveLength(1);
    expect(group.element().querySelector('[role="status"]')).toBeNull();
    refresh.resolve(PAGE);
    await expect.poll(() => fixture.result().query.isFetching).toBe(false);
    expect(button).toBeEnabled();
    expect(progress()).toBeNull();
  } finally {
    await emulateMotion("reduce");
  }
});

const INVALID_DELAYS = [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
it.each(INVALID_DELAYS)(
  "rejects an invalid local delay (%s) instead of inheriting",
  async (loadingDelayMs) => {
    expect(INVALID_DELAYS).toHaveLength(4);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const binding = defineTableConfig(DEFINITION, {
      queryOptions: (input) => ({
        queryKey: ["invalid-delay", input],
        queryFn: () => Promise.resolve(PAGE),
      }),
    });
    function View() {
      const records = useTableSearch(binding, { syncToUrl: false });
      return (
        <TenonConfigProvider config={{ components: { table: { loadingDelayMs: 700 } } }}>
          <TenonTable
            table={records}
            columns={COLUMNS}
            label="Records"
            loadingDelayMs={loadingDelayMs}
          />
        </TenonConfigProvider>
      );
    }
    const router = createRouter({
      routeTree: createRootRoute({
        component: View,
        errorComponent: ({ error }) => (
          <p role="alert">{error instanceof Error ? error.name : "Unknown error"}</p>
        ),
      }),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    await router.load();
    const queryClient = createQueryClient({
      onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
    });
    await render(
      <I18nextProvider i18n={createI18n()}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    );
    await expect.element(page.getByRole("alert")).toHaveTextContent("ZodError");
    expect(document.querySelector("table")).toBeNull();
    queryClient.clear();
  },
);

it("replaces first-load feedback while the native Query request is paused", async () => {
  onlineManager.setOnline(false);
  const pending = Promise.withResolvers<Page>();
  const fixture = await mountCard({ response: pending.promise });
  expect(fixture.result().query.isPending).toBe(true);
  expect(fixture.result().query.isFetching).toBe(false);
  expect(fixture.result().query.fetchStatus).toBe("paused");
  expect(fixture.request).not.toHaveBeenCalled();
  await expect
    .element(
      page.getByText("You're offline. Loading will continue when you're back online.", {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(skeletons()).toHaveLength(0);
  await expect.element(group).toHaveAttribute("aria-busy", "false");
  expect(status()).toBe("");
  expect(progress()).toBeNull();
  onlineManager.setOnline(true);
  await expect.poll(() => fixture.request.mock.calls.length).toBe(1);
  await expect.poll(() => skeletons().length).toBe(10);
  expect(status()).toMatch(/Loading/);
  pending.reject(new TenonCommunicationException("network"));
  await expect.poll(() => fixture.result().query.isError).toBe(true);
  await expect.element(page.getByRole("alert")).toBeVisible();
  expect(skeletons()).toHaveLength(0);
  await expect.element(page.getByText("No records yet")).not.toBeInTheDocument();
});

it("labels cached and previous-condition rows once during paused reads and restores native fetching", async () => {
  const reference = await render(<RiWifiOffLine />);
  const offlineGlyph = reference.container.querySelector("path")?.getAttribute("d");
  expect(offlineGlyph).toBeTruthy();
  await reference.unmount();
  const fixture = await mountCard();
  await expect.element(firstRecord).toBeVisible();
  const row = table().querySelector("tbody tr");
  onlineManager.setOnline(false);
  const refreshing = fixture.result().query.refetch();
  const waiting = page.getByText("You're offline. Loading will continue when you're back online.", {
    exact: true,
  });
  await expect.element(waiting).toBeVisible();
  const notice = waiting.element().closest('[data-slot="alert"]');
  expect(notice).not.toBeNull();
  expect(notice).toHaveAttribute("data-status", "warning");
  expect(notice).not.toHaveAttribute("role");
  expect(notice).not.toHaveAttribute("aria-live");
  expect(notice?.querySelectorAll("svg")).toHaveLength(1);
  expect(notice?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(notice?.querySelector("svg path")?.getAttribute("d")).toBe(offlineGlyph);
  expect(notice?.querySelectorAll("button")).toHaveLength(0);
  expect(table().querySelector("tbody tr")).toBe(row);
  expect(progress()).toBeNull();
  expect(status()).toBe("");
  await userEvent.click(page.getByRole("button", { name: "Show search", exact: true }));
  const input = page.getByRole("searchbox", { name: "Search", exact: true });
  await userEvent.fill(input, "Second");
  await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(true);
  await expect
    .element(
      page.getByText(
        "You're offline. Showing previous results; loading will continue when you're back online.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(waiting).not.toBeInTheDocument();
  await expect.element(input).toHaveFocus();
  expect(table().querySelector("tbody tr")).toBe(row);
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValue(pending.promise);
  onlineManager.setOnline(true);
  await expect.poll(() => fixture.result().query.isFetching).toBe(true);
  await expect.element(page.getByText(/You're offline\./)).not.toBeInTheDocument();
  expect(fixture.container.querySelector('[data-slot="alert"]')).toBeNull();
  expect(status()).toMatch(/Loading/);
  await expect.poll(() => progress()).not.toBeNull();
  pending.resolve(PAGE);
  await refreshing;
  await expect.poll(() => fixture.result().query.isFetching).toBe(false);
});

it.each([true, false])(
  "shows pending instead of empty copy across a zero-row address change (filtered=%s)",
  async (filtered) => {
    const fixture = await mountCard({
      search: filtered ? { status: "queued" } : {},
      response: Promise.resolve(EMPTY_PAGE),
    });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    await expect
      .element(page.getByText(filtered ? "No matching results" : "No records yet"))
      .toBeVisible();
    const pending = Promise.withResolvers<Page>();
    fixture.request.mockReturnValueOnce(pending.promise);
    if (filtered) {
      await userEvent.click(clearFilters);
    } else {
      await fixture.result().table.setSearch({ status: "ready" });
    }
    await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(true);
    expect(table().querySelectorAll('tbody [data-slot="skeleton"]')).toHaveLength(10);
    expect(status()).toMatch(/Loading/);
    await expect.element(page.getByText("No records yet")).not.toBeInTheDocument();
    await expect.element(page.getByText("No matching results")).not.toBeInTheDocument();
    await expect.element(clearFilters).not.toBeInTheDocument();
    pending.resolve(filtered ? EMPTY_PAGE : PAGE);
    await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(false);
    expect(skeletons()).toHaveLength(0);
    await expect
      .element(page.getByText(filtered ? "No records yet" : "First record", { exact: true }))
      .toBeVisible();
    expect(fixture.result().table.search.status).toBe(filtered ? undefined : "ready");
  },
);

it("defers custom empty content until the new zero-row address is confirmed", async () => {
  const fixture = await mountCard({
    response: Promise.resolve(EMPTY_PAGE),
    empty: <p>Custom empty</p>,
  });
  const custom = page.getByText("Custom empty", { exact: true });
  await expect.element(custom).toBeVisible();
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  await fixture.result().table.setSearch({ status: "queued" });
  await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(true);
  expect(table().querySelectorAll('tbody [data-slot="skeleton"]')).toHaveLength(10);
  expect(status()).toMatch(/Loading/);
  await expect.element(custom).not.toBeInTheDocument();
  pending.resolve(EMPTY_PAGE);
  await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(false);
  await expect.element(custom).toBeVisible();
});

it("keeps skeleton cells within native visible columns, pins and density without invoking real cells", async () => {
  const pending = Promise.withResolvers<Page>();
  const cell = vi.fn<() => string>(() => "Rendered record");
  const columns = COLUMN_HELPER.columns([
    COLUMN_HELPER.accessor("title", { header: "Title", cell }),
    COLUMN_HELPER.accessor("priority", { header: "Priority", meta: { valueType: "number" } }),
    COLUMN_HELPER.accessor("status", { header: "Status" }),
  ]);
  await mountCard({
    columns,
    response: pending.promise,
    settings: {
      value: {
        order: ["priority", "title", "status"],
        hidden: ["status"],
        density: "compact",
        pinning: { start: [], end: ["title"] },
      },
      onChange: () => {},
    },
  });
  const cells = [...table().querySelectorAll<HTMLTableCellElement>("tbody tr:first-child td")];
  expect(cells).toHaveLength(2);
  // The pinned Title skeleton sticks and takes the Title column's width.
  expect(getComputedStyle(cells[1] ?? document.body).position).toBe("sticky");
  expect(cells[1]?.style.width).toBe("var(--col-0-size)");
  expect(table().style.getPropertyValue("--col-0-size")).toBe(
    `${Math.round(cells[1]?.getBoundingClientRect().width ?? 0)}px`,
  );
  expect(skeletons()).toHaveLength(10);
  expect(cell).not.toHaveBeenCalled();
  pending.resolve(PAGE);
  await expect.element(page.getByText("Rendered record", { exact: true })).toBeVisible();
  expect(skeletons()).toHaveLength(0);
});

const CHANGES = ["keyword", "sort", "page"] as const;
it("lists every retained-row change", () => {
  expect(CHANGES).toHaveLength(3);
});
it.each(CHANGES)(
  "retains row nodes with indeterminate Primary progress during a %s request",
  async (change) => {
    const fixture = await mountCard();
    await expect.element(firstRecord).toBeVisible();
    const row = table().querySelector("tbody tr");
    const pending = Promise.withResolvers<Page>();
    fixture.request.mockReturnValueOnce(pending.promise);
    if (change === "keyword") {
      await fixture.result().table.setSearch({ q: "Second" });
    } else if (change === "sort") {
      await fixture.result().table.setSearch({ sort: "-title" });
    } else {
      await fixture.result().table.setSearch({ page: 2 });
    }
    await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(true);
    expect(table().querySelector("tbody tr")).toBe(row);
    expect(row?.textContent).toMatch(/First record/);
    expect(skeletons()).toHaveLength(0);
    // The indeterminate bar moves only while motion is allowed.
    await expect.poll(() => progress()).not.toBeNull();
    expect(animation(progress(), "navigation-progress")).toBeUndefined();
    await emulateMotion("no-preference");
    try {
      await expect.poll(() => animation(progress(), "navigation-progress")).toBeDefined();
    } finally {
      await emulateMotion("reduce");
    }
    pending.resolve({
      ...PAGE,
      pagination: {
        ...PAGE.pagination,
        page: change === "page" ? 2 : 1,
        pageCount: change === "page" ? 2 : 1,
        total: change === "page" ? 51 : 1,
        hasPreviousPage: change === "page",
      },
    });
    await expect.poll(() => fixture.result().query.isFetching).toBe(false);
    expect(progress()).toBeNull();
  },
);

it("shows skeletons while refreshing its own zero-row response, then restores confirmed empty or failure", async () => {
  const fixture = await mountCard({
    search: { status: "queued" },
    response: Promise.resolve(EMPTY_PAGE),
  });
  const noMatches = page.getByText("No matching results");
  await expect.element(noMatches).toBeVisible();
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  const fetching: ReturnType<Query["refetch"]> = fixture.result().query.refetch();
  await expect.poll(() => fixture.result().query.isFetching).toBe(true);
  expect(fixture.result().query.isPlaceholderData).toBe(false);
  await expect.poll(() => skeletons().length).toBe(10);
  await expect.element(noMatches).not.toBeInTheDocument();
  expect(progress()).toBeNull();
  await expect.element(clearFilters).not.toBeInTheDocument();
  pending.reject(new TenonCommunicationException("network"));
  await fetching;
  await expect.poll(() => fixture.result().query.isError).toBe(true);
  expect(skeletons()).toHaveLength(0);
  await expect.element(noMatches).toBeVisible();
  await expect.element(page.getByRole("alert")).toMatchTextContent("Try again");
});

it("renders native pending, new-address failure and same-address refresh failure", async () => {
  const fixture = await mountCard();
  await expect.element(firstRecord).toBeVisible();
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  await fixture.result().table.setSearch({ q: "Missing" });
  await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(true);
  await expect.element(firstRecord).toBeVisible();
  pending.reject(new TenonCommunicationException("network"));
  await expect.element(page.getByRole("alert")).toBeVisible();
  await expect.element(firstRecord).not.toBeInTheDocument();
  await fixture.result().table.setSearch({ q: undefined });
  await expect.element(firstRecord).toBeVisible();
  fixture.request.mockRejectedValueOnce(new TenonCommunicationException("network"));
  await fixture.result().query.refetch();
  await expect.poll(() => fixture.result().query.isError).toBe(true);
  await expect.element(firstRecord).toBeVisible();
  await expect.element(page.getByRole("alert")).toMatchTextContent("Try again");
});

it("rerenders only the affected row for flash and busy changes and registers the real focus fallback", async () => {
  const renders = new Map<string, number>();
  function RowProbe({ id }: { id: string }) {
    const state = useTableRowFeedback(id);
    renders.set(id, (renders.get(id) ?? 0) + 1);
    return (
      <span>
        {id}:{state.isBusy ? "busy" : "idle"}
      </span>
    );
  }
  const columns = COLUMN_HELPER.columns([
    COLUMN_HELPER.display({ id: "probe", cell: ({ row }) => <RowProbe id={row.id} /> }),
  ]);
  const fixture = await mountCard({
    columns,
    toolbar: false,
    response: Promise.resolve({
      ...PAGE,
      items: [
        ...PAGE.items,
        {
          id: "two",
          title: "Second",
          status: "ready",
          enabled: false,
          rank: 0,
          priority: 3,
          code: "",
        },
      ],
    }),
  });
  await expect.element(page.getByText("two:idle", { exact: true })).toBeVisible();
  const actions = fixture.result().actions;
  const baseline = new Map(renders);
  // The flash starts on the next frame; its 1200ms end is a later render of the same row.
  actions.onAcknowledged({ rowId: "one" });
  await expect.poll(() => renders.get("one")).toBe((baseline.get("one") ?? 0) + 1);
  expect(renders.get("two")).toBe(baseline.get("two"));
  const pending = Promise.withResolvers<void>();
  const running = actions.run("one", () => pending.promise, { success: "Saved" });
  await expect.element(page.getByText("one:busy", { exact: true })).toBeVisible();
  expect(renders.get("two")).toBe(baseline.get("two"));
  pending.resolve();
  await running;
  await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Records");
  expect(renders.get("two")).toBe(baseline.get("two"));
});

it("suppresses an obsolete same-address read error during paused Retry without clearing it", async () => {
  const fixture = await mountCard();
  await expect.element(firstRecord).toBeVisible();
  const failure = new TenonCommunicationException("network");
  fixture.request.mockRejectedValueOnce(failure);
  await fixture.result().query.refetch();
  await expect.element(page.getByRole("alert")).toBeVisible();
  onlineManager.setOnline(false);
  const retry = fixture.result().query.refetch();
  await expect
    .element(
      page.getByText("You're offline. Loading will continue when you're back online.", {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(fixture.result().query.error).toBe(failure);
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(firstRecord).toBeVisible();
  onlineManager.setOnline(true);
  await retry;
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
});
