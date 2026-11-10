import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
// Long enough that the first read after mounting is still inside the wait on a loaded machine.
const GLOBAL_DELAY_MS = 1000;
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, RecordRow>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", {
    header: "Name",
    cell: ({ row }) => <input aria-label="Record name" defaultValue={row.original.name} />,
  }),
]);

// The old matchMedia stub answered every query, including the desktop one, with a match.
beforeEach(async () => {
  await page.viewport(1280, 800);
});

const group = page.getByRole("group", { name: "Loading records" });
const recordName = page.getByRole("textbox", { name: "Record name" });

// The table's delayed reveal is a CSS animation whose delay reads `--loading-delay`; its timing is
// the effect the variable has.
function revealDelay(element: Element | null | undefined) {
  const reveal = element
    ?.getAnimations()
    .find(
      (animation) =>
        animation instanceof CSSAnimation && animation.animationName === "loading-reveal",
    );
  return reveal?.effect?.getTiming().delay;
}
// The skeleton body and progress bar are hidden from assistive technology, so no locator reaches them.
function skeletonBody() {
  return group.element().querySelector("tbody");
}
function progress() {
  return group.element().querySelector<HTMLElement>('[data-slot="table-progress"]');
}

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
        isPaused={false}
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
  await render(
    <I18nextProvider i18n={createI18n()}>
      <RouterProvider router={router} />
    </I18nextProvider>,
  );
  // The state setter is published by the mounted view; each caller then waits for what it renders.
  return {
    update(patch: Partial<LoadingState>) {
      if (!replace) {
        throw new Error("Mounted loading fixture missing");
      }
      replace(patch);
    },
  };
}

it("uses the shared standalone default on native skeletons with immediate busy/output", async () => {
  const fixture = await mount({ items: [], isFetching: true, isPending: true });
  await expect.element(group).toHaveAttribute("aria-busy", "true");
  // One announcement: the table's output, not a second status from a progress Loading.
  expect(page.getByRole("status").all()).toHaveLength(1);
  await expect.element(page.getByRole("status")).toHaveTextContent("Loading…");
  expect(group.element().querySelectorAll("output")).toHaveLength(1);
  // The accessibility tree skips the aria-hidden skeleton body, so check the DOM for a second status.
  expect(document.body.querySelector("[role=status]")).toBeNull();
  expect(progress()).toBeNull();
  const table = group.element().querySelector("table");
  expect([...(table?.children ?? [])].map((child) => child.tagName)).toStrictEqual([
    "COLGROUP",
    "THEAD",
    "TBODY",
  ]);
  const body = skeletonBody();
  // The skeleton body waits out the delay through Loading's reveal; it does not render Loading, so
  // loading.browser.test.tsx does not cover it.
  expect(revealDelay(body)).toBe(LOADING_DELAY_MS);
  expect(body?.getAttribute("aria-hidden")).toBe("true");
  expect(body?.querySelectorAll(":scope > tr > td > [data-slot=skeleton]")).toHaveLength(5);
  fixture.update({ loadingDelayMs: 0 });
  await expect.poll(() => revealDelay(skeletonBody())).toBe(0);
  expect(skeletonBody()).toBe(body);
  if (!body) {
    throw new Error("Expected the skeleton body");
  }
  expect(getComputedStyle(body).visibility).toBe("visible");
  fixture.update({ isPending: false, isFetching: false });
  await expect.element(page.getByText("Confirmed empty")).toBeVisible();
  expect(body.isConnected).toBe(false);
  await expect.element(group).toHaveAttribute("aria-busy", "false");
  await expect.element(page.getByRole("status")).toHaveTextContent("");
  fixture.update({ isPending: true, isFetching: true });
  await expect.element(page.getByText("Confirmed empty")).not.toBeInTheDocument();
  expect(skeletonBody()).not.toBeNull();
  expect(skeletonBody()).not.toBe(body);
});

it("reactively resolves global/local/undefined/zero for both exclusive indicators without replacing rows", async () => {
  const fixture = await mount({
    items: [],
    isPending: true,
    isFetching: true,
    withProvider: true,
    globalLoadingDelayMs: GLOBAL_DELAY_MS,
  });
  const skeleton = skeletonBody();
  if (!skeleton) {
    throw new Error("Expected the skeleton body");
  }
  // The skeleton stays hidden while the Provider's delay runs.
  expect(getComputedStyle(skeleton).visibility).toBe("hidden");
  const delays = [
    { patch: { loadingDelayMs: 125.5 }, expected: 125.5 },
    { patch: { loadingDelayMs: 0 }, expected: 0 },
    { patch: { loadingDelayMs: undefined }, expected: GLOBAL_DELAY_MS },
    { patch: { globalLoadingDelayMs: 0 }, expected: 0 },
  ];
  expect(revealDelay(skeleton)).toBe(GLOBAL_DELAY_MS);
  expect(delays).toHaveLength(4);
  for (const { patch, expected } of delays) {
    fixture.update(patch);
    await expect.poll(() => revealDelay(skeletonBody())).toBe(expected);
    expect(skeletonBody()).toBe(skeleton);
    expect(progress()).toBeNull();
  }
  fixture.update({ items: ROWS, isPending: false, isFetching: false });
  await userEvent.fill(recordName, "Native unsaved draft");
  const input = recordName.element();
  const row = input.closest("tr");
  fixture.update({ isFetching: true, globalLoadingDelayMs: 900 });
  await expect.poll(() => progress()).not.toBeNull();
  const bar = progress();
  const reveal = bar?.querySelector(":scope > span");
  await expect.poll(() => revealDelay(reveal)).toBe(900);
  expect(bar?.getAttribute("aria-hidden")).toBe("true");
  // The progress Loading is silent, and hidden besides: the table's output stays the only status.
  expect(page.getByRole("status").all()).toHaveLength(1);
  expect(bar?.querySelector('[role="status"]')).toBeNull();
  // Under the project's reduced motion the bar stops moving and fills the track instead.
  const indicator = reveal?.querySelector(":scope > span > span");
  if (!bar || !indicator) {
    throw new Error("Expected the progress indicator");
  }
  expect(getComputedStyle(indicator).animationName).toBe("none");
  expect(indicator.getBoundingClientRect().width).toBe(bar.getBoundingClientRect().width);
  expect(group.element().querySelector('[data-slot="skeleton"]')).toBeNull();
  for (const { patch, expected } of [
    { patch: { loadingDelayMs: 125.5 }, expected: 125.5 },
    { patch: { loadingDelayMs: 0 }, expected: 0 },
    { patch: { loadingDelayMs: undefined }, expected: 700 },
    { patch: { globalLoadingDelayMs: 0 }, expected: 0 },
  ]) {
    fixture.update({ globalLoadingDelayMs: 700, ...patch });
    await expect.poll(() => revealDelay(progress()?.querySelector(":scope > span"))).toBe(expected);
    expect(progress()?.querySelector(":scope > span")).toBe(reveal);
    expect(recordName.element().closest("tr")).toBe(row);
    expect(recordName.element()).toBe(input);
    await expect.element(recordName).toHaveValue("Native unsaved draft");
    await expect.element(recordName).toHaveFocus();
  }
  fixture.update({ isFetching: false });
  await expect.poll(() => progress()).toBeNull();
  expect(bar.isConnected).toBe(false);
  expect(recordName.element().closest("tr")).toBe(row);
  fixture.update({ isFetching: true });
  await expect.poll(() => progress()).not.toBeNull();
  expect(progress()).not.toBe(bar);
  expect(recordName.element()).toBe(input);
});

it.each(INVALID_DELAYS)(
  "rejects an invalid local delay (%s) instead of inheriting",
  async (loadingDelayMs) => {
    expect(INVALID_DELAYS).toHaveLength(4);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await mount({
      items: [],
      isFetching: true,
      isPending: true,
      withProvider: true,
      globalLoadingDelayMs: 700,
      loadingDelayMs,
    });
    await expect.element(page.getByRole("alert")).toHaveTextContent("ZodError");
    expect(document.querySelector("table")).toBeNull();
  },
);
