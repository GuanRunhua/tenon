// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { LOADING_DELAY_MS } from "#/components/feedback/loading/constants/loading.constants.ts";
import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import type { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";
import { useTableSettings } from "../../hooks/use-table-settings.ts";
import { DataTable } from "./data-table.tsx";

type RecordRow = { id: string; name: string };
type LoadingState = {
  items: readonly RecordRow[];
  isFetching: boolean;
  isPending: boolean;
  loadingDelayMs?: number;
  globalLoadingDelayMs?: number;
  withProvider?: boolean;
};
const ROWS: readonly RecordRow[] = [{ id: "a", name: "Retained record" }];
const INVALID_DELAYS = [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, RecordRow>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", {
    header: "Name",
    cell: ({ row }) => <input aria-label="Record name" defaultValue={row.original.name} />,
  }),
]);
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Seed the actual Provider and settings owner; no ambient config is threaded through DataTable.
async function mount(initial: LoadingState) {
  let replace: ((patch: Partial<LoadingState>) => void) | undefined;
  function View() {
    const [state, setState] = useState(initial);
    useEffect(() => {
      replace = (patch) => setState((previous) => ({ ...previous, ...patch }));
    }, []);
    const settings = useTableSettings(COLUMNS);
    const table = (
      <DataTable
        items={state.items}
        columns={COLUMNS}
        sortFields={[]}
        sort={undefined}
        defaultSort="name"
        onSortChange={() => {}}
        page={1}
        pageSize={20}
        total={undefined}
        isFetching={state.isFetching}
        isPending={state.isPending}
        loadingDelayMs={state.loadingDelayMs}
        empty={state.isFetching || state.isPending ? null : <p>Confirmed empty</p>}
        settings={settings}
        label="Loading records"
      />
    );
    return state.withProvider ? (
      <TenonConfigProvider
        config={{ components: { table: { loadingDelayMs: state.globalLoadingDelayMs } } }}
      >
        {table}
      </TenonConfigProvider>
    ) : (
      table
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
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <RouterProvider router={router} />
      </I18nextProvider>,
    ),
  );
  return {
    container,
    async update(patch: Partial<LoadingState>) {
      if (!replace) {
        throw new Error("Mounted loading fixture missing");
      }
      await act(async () => replace?.(patch));
    },
  };
}

// jsdom proves CSS wiring and React lifetimes; native visibility/timing belongs to browser checks.
it("uses the shared standalone default on native skeletons with immediate busy/output", async () => {
  const fixture = await mount({ items: [], isFetching: true, isPending: true });
  const group = fixture.container.querySelector<HTMLElement>('[role="group"]');
  expect(group?.style.getPropertyValue("--loading-delay")).toBe(`${LOADING_DELAY_MS}ms`);
  expect(group?.getAttribute("aria-busy")).toBe("true");
  expect(group?.querySelectorAll("output")).toHaveLength(1);
  expect(group?.querySelector("output")?.textContent).toBe("Loading…");
  expect(fixture.container.querySelector("[role=status]")).toBeNull();
  expect(fixture.container.querySelector('[data-slot="table-progress"]')).toBeNull();
  const table = fixture.container.querySelector("table");
  expect([...(table?.children ?? [])].map((child) => child.tagName)).toStrictEqual([
    "COLGROUP",
    "THEAD",
    "TBODY",
  ]);
  const body = table?.querySelector("tbody");
  // The skeleton body waits out the delay through Loading's reveal; it does not render Loading, so
  // loading.browser.test.tsx does not cover it.
  expect(body?.classList).toContain("animate-loading-reveal");
  expect(body?.getAttribute("aria-hidden")).toBe("true");
  expect(body?.querySelectorAll(":scope > tr > td > [data-slot=skeleton]")).toHaveLength(5);
  await fixture.update({ loadingDelayMs: 0 });
  expect(table?.querySelector("tbody")).toBe(body);
  expect(group?.style.getPropertyValue("--loading-delay")).toBe("0ms");
  await fixture.update({ isPending: false, isFetching: false });
  expect(fixture.container.textContent).toContain("Confirmed empty");
  expect(body?.isConnected).toBe(false);
  expect(group?.getAttribute("aria-busy")).toBe("false");
  expect(group?.querySelector("output")?.textContent).toBe("");
  await fixture.update({ isPending: true, isFetching: true });
  expect(table?.querySelector("tbody")).not.toBe(body);
  expect(fixture.container.textContent).not.toContain("Confirmed empty");
});

it("reactively resolves global/local/undefined/zero for both exclusive indicators without replacing rows", async () => {
  const fixture = await mount({
    items: [],
    isPending: true,
    isFetching: true,
    withProvider: true,
    globalLoadingDelayMs: 700,
  });
  const group = fixture.container.querySelector<HTMLElement>('[role="group"]');
  const skeleton = fixture.container.querySelector("tbody");
  const delays = [
    { patch: { loadingDelayMs: 125.5 }, expected: "125.5ms" },
    { patch: { loadingDelayMs: 0 }, expected: "0ms" },
    { patch: { loadingDelayMs: undefined }, expected: "700ms" },
    { patch: { globalLoadingDelayMs: 0 }, expected: "0ms" },
  ];
  expect(group?.style.getPropertyValue("--loading-delay")).toBe("700ms");
  expect(delays).toHaveLength(4);
  for (const { patch, expected } of delays) {
    await fixture.update(patch);
    expect(group?.style.getPropertyValue("--loading-delay")).toBe(expected);
    expect(fixture.container.querySelector("tbody")).toBe(skeleton);
    expect(fixture.container.querySelector('[data-slot="table-progress"]')).toBeNull();
  }
  await fixture.update({ items: ROWS, isPending: false, isFetching: false });
  const row = fixture.container.querySelector("tbody tr");
  const input = fixture.container.querySelector("input");
  if (!input) {
    throw new Error("Expected retained record input");
  }
  input.value = "Native unsaved draft";
  input.focus();
  await fixture.update({ isFetching: true, globalLoadingDelayMs: 900 });
  const progress = fixture.container.querySelector('[data-slot="table-progress"]');
  const reveal = progress?.querySelector<HTMLElement>(".animate-loading-reveal");
  expect(reveal?.style.getPropertyValue("--loading-delay")).toBe("900ms");
  expect(progress?.getAttribute("aria-hidden")).toBe("true");
  expect(progress?.querySelector('[role="status"]')).toBeNull();
  expect(progress?.querySelector(".animate-navigation-progress")?.classList).toContain(
    "motion-reduce:animate-none",
  );
  expect(fixture.container.querySelector('[data-slot="skeleton"]')).toBeNull();
  for (const { patch, expected } of delays) {
    await fixture.update({ globalLoadingDelayMs: 700, ...patch });
    expect(reveal?.style.getPropertyValue("--loading-delay")).toBe(expected);
    expect(progress?.querySelector(".animate-loading-reveal")).toBe(reveal);
    expect(fixture.container.querySelector("tbody tr")).toBe(row);
    expect(fixture.container.querySelector("input")).toBe(input);
    expect(input.value).toBe("Native unsaved draft");
    expect(document.activeElement).toBe(input);
  }
  await fixture.update({ isFetching: false });
  expect(progress?.isConnected).toBe(false);
  expect(fixture.container.querySelector('[data-slot="table-progress"]')).toBeNull();
  expect(fixture.container.querySelector("tbody tr")).toBe(row);
  await fixture.update({ isFetching: true });
  expect(fixture.container.querySelector('[data-slot="table-progress"]')).not.toBe(progress);
  expect(fixture.container.querySelector("input")).toBe(input);
});

it.each(INVALID_DELAYS)(
  "rejects an invalid local delay (%s) instead of inheriting",
  async (loadingDelayMs) => {
    expect(INVALID_DELAYS).toHaveLength(4);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fixture = await mount({
      items: [],
      isFetching: true,
      isPending: true,
      withProvider: true,
      globalLoadingDelayMs: 700,
      loadingDelayMs,
    });
    expect(fixture.container.querySelector('[role="alert"]')?.textContent).toBe("ZodError");
    expect(fixture.container.querySelector("table")).toBeNull();
  },
);
