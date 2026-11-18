import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { CSSProperties } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { defineTableConfig } from "./factories/table-config.factory.ts";
import { useTableSearch } from "./hooks/use-table-search.ts";
import { TenonTable } from "./tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "./tenon-table.tsx";

const DEFINITION = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true } },
  defaultSort: "name",
});
type Input = z.output<typeof DEFINITION.offsetInput>;
type Page = z.output<typeof DEFINITION.offsetOutput>;
const PAGE: Page = {
  items: Array.from({ length: 20 }, (_, index) => ({
    id: String(index + 1),
    name: `Tool record ${index + 1}`,
  })),
  pagination: {
    page: 1,
    pageSize: 20,
    total: 20,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
const COLUMNS = HELPER.columns([HELPER.accessor("name", { header: "Name" })]);
// The app frame without a fixed app footer, its page area as tall as the viewport.
const FRAME_STYLE: CSSProperties & Record<`--${string}`, string> = {
  "--app-footer-reserve": "0px",
};
let cache: ReturnType<typeof createQueryClient> | undefined;

afterEach(() => {
  cache?.clear();
  cache = undefined;
  localStorage.clear();
});

// `inPage` renders the table as the body of a filling page in the app frame's scrolling page area.
// `layout="table"` keeps the table below 768px, where cards show by default.
async function mountTools({
  height,
  inPage = false,
  layout,
}: { height?: "viewport" | "auto"; inPage?: boolean; layout?: "table" } = {}) {
  const queryClient = createQueryClient({ onAuthError: () => undefined });
  cache = queryClient;
  function options(input: z.input<typeof DEFINITION.offsetInput>): UseQueryOptions<
    Page,
    Error,
    Page,
    readonly ["tool-rows", Input]
  > & {
    queryFn: QueryFunction<Page, readonly ["tool-rows", Input]>;
  } {
    return {
      queryKey: ["tool-rows", DEFINITION.offsetInput.parse(input)],
      queryFn: async () => PAGE,
    };
  }
  const binding = defineTableConfig(DEFINITION, { queryOptions: options });
  function ToolsPage() {
    const table = useTableSearch(binding, { syncToUrl: false });
    const view = (
      <TenonTable
        table={table}
        columns={COLUMNS}
        label="Tool rows"
        toolbar={{ tools: { fullscreen: true } }}
        height={height}
        layout={layout}
      />
    );
    if (!inPage) {
      return view;
    }
    return (
      <PageContainer header={{ title: "Tools" }} content={{ fill: true }}>
        {view}
      </PageContainer>
    );
  }
  const base = createRootRoute({
    component: () =>
      inPage ? (
        <div className="app-frame" data-scroll-mode="content" style={FRAME_STYLE}>
          <div className="app-content-column">
            <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: "100dvh" }}>
              <div className="app-page-outlet">
                <Outlet />
              </div>
            </main>
          </div>
        </div>
      ) : (
        <main id={MAIN_CONTENT_ID}>
          <h1>Page heading</h1>
          <Outlet />
        </main>
      ),
  });
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: { id: "tool-owner" } }),
    component: Outlet,
  });
  const tools = createRoute({ getParentRoute: () => app, path: "tools", component: ToolsPage });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([tools])]),
    history: createMemoryHistory({ initialEntries: ["/tools"] }),
  });
  await router.load();
  await render(
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.element(page.getByText("Tool record 1", { exact: true })).toBeVisible();
}

async function enterFullscreen() {
  await userEvent.click(page.getByRole("button", { name: "Full screen", exact: true }));
}

it("lays the full-screen table over the whole viewport within an even margin", async () => {
  await page.viewport(1280, 800);
  await mountTools();
  await enterFullscreen();
  await expect.element(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
  const card = page.getByRole("region", { name: "Tool rows" }).element().getBoundingClientRect();
  const margins = [
    card.left,
    card.top,
    window.innerWidth - card.right,
    window.innerHeight - card.bottom,
  ].map(Math.round);
  expect(margins).toStrictEqual(margins.map(() => margins[0]));
  expect(margins[0]).toBeLessThan(24);
});

it("scrolls the full-screen rows of the narrowest desktop under a header that stays in view", async () => {
  await page.viewport(768, 640);
  await mountTools();
  await enterFullscreen();
  const header = page.getByRole("button", { name: "Sort Name descending" });
  const last = page.getByText("Tool record 20", { exact: true });
  await expect.element(last).not.toBeInViewport();
  await userEvent.wheel(page.getByRole("table"), { delta: { y: 2000 } });
  await expect.element(last).toBeInViewport({ ratio: 1 });
  await expect.element(header).toBeInViewport({ ratio: 1 });
});

function box(element: Element) {
  return element.getBoundingClientRect();
}

it("fills a filling page body from 768px, scrolling its rows within, above a 320px floor", async () => {
  await page.viewport(1280, 800);
  await mountTools({ inPage: true });
  const main = page.getByRole("main").element();
  const card = page.getByRole("region", { name: "Tool rows" }).element();
  const last = page.getByText("Tool record 20", { exact: true });
  // The card ends where the filling page's content ends, so the page itself does not scroll.
  const pageRoot = main.querySelector("[data-page-fill]");
  if (!pageRoot) {
    throw new Error("Expected the filling page");
  }
  const contentBottom =
    box(pageRoot).bottom - Number.parseFloat(getComputedStyle(pageRoot).paddingBottom);
  expect(Math.round(box(card).bottom)).toBe(Math.round(contentBottom));
  expect(main.scrollHeight).toBe(main.clientHeight);
  await expect.element(last).not.toBeInViewport();
  await userEvent.wheel(page.getByRole("table"), { delta: { y: 2000 } });
  await expect.element(last).toBeInViewport({ ratio: 1 });
  expect(main.scrollTop).toBe(0);
  // In a low page area the table keeps its floor and the page scrolls instead.
  await page.viewport(1280, 360);
  await expect.poll(() => Math.round(box(card).height)).toBeGreaterThanOrEqual(320);
  expect(main.scrollHeight).toBeGreaterThan(main.clientHeight);
});

it.each([
  ["with height auto", 1280, "auto"],
  ["on a phone", 390, "viewport"],
] as const)(
  "keeps the card's natural height %s, scrolling the page to the last row",
  async (_, width, height) => {
    await page.viewport(width, 800);
    await mountTools({ inPage: true, height, layout: "table" });
    const main = page.getByRole("main").element();
    const last = page.getByText("Tool record 20", { exact: true });
    // The card holds the whole table, which is taller than the page area.
    expect(box(page.getByRole("region", { name: "Tool rows" }).element()).height).toBeGreaterThan(
      box(page.getByRole("table").element()).height,
    );
    expect(main.scrollHeight).toBeGreaterThan(main.clientHeight);
    await expect.element(last).not.toBeInViewport();
    await userEvent.wheel(page.getByRole("table"), { delta: { y: 2000 } });
    await expect.element(last).toBeInViewport({ ratio: 1 });
    expect(main.scrollTop).toBeGreaterThan(0);
  },
);
