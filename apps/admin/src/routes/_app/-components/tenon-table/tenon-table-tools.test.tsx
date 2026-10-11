// @vitest-environment jsdom
import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { TableSearchController } from "#/routes/_app/-hooks/use-table-search.ts";
import { useTableSearch } from "#/routes/_app/-hooks/use-table-search.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { TenonTable } from "./tenon-table.tsx";
import type { EnumOptions, TenonTableProps, TENON_TABLE_FEATURES } from "./tenon-table.tsx";

const CHOICES = ["own", "toString", "__proto__", "constructor"] as const;
const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    state: z.enum(CHOICES),
    phase: z.enum(CHOICES),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true },
    state: { valueType: VALUE_TYPES.ENUM, search: true },
    phase: { valueType: VALUE_TYPES.ENUM, search: true },
  },
  defaultSort: "name",
});

it.each([false, true])(
  "refreshes once, preserves rows/state after failure and exposes pending in memory=%s",
  async (memory) => {
    const fixture = await mountTools({ memory });
    const before = fixture.result().table.search;
    const href = fixture.router.state.location.href;
    const pending = Promise.withResolvers<Page>();
    fixture.request.mockReturnValueOnce(pending.promise);
    const refresh = await clickControl(fixture.container, 'button[aria-label="Refresh"]');
    await waitForTools(() => expect(fixture.request).toHaveBeenCalledTimes(2));
    expect(refresh.getAttribute("disabled")).not.toBeNull();
    expect(refresh.querySelector("svg")?.classList.contains("motion-safe:animate-spin")).toBe(true);
    await act(async () => refresh.click());
    expect(fixture.request).toHaveBeenCalledTimes(2);
    await act(async () => pending.reject(new TenonCommunicationException("network")));
    await waitForTools(() => expect(fixture.result().query.isError).toBe(true));
    expect(refresh.getAttribute("disabled")).toBeNull();
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("Tool record");
    expect(fixture.container.querySelector('[role="alert"]')?.textContent).toContain(
      fixture.i18n.t("errors.backgroundRefresh"),
    );
    expect(document.querySelector('[data-slot="toast"]')).toBeNull();
    expect(fixture.result().table.search).toStrictEqual(before);
    expect(fixture.router.state.location.href).toBe(href);
  },
);
type Input = z.output<typeof DEFINITION.offsetInput>;
type Page = z.output<typeof DEFINITION.offsetOutput>;
type Key = readonly ["tool-rows", Input];
const PAGE: Page = {
  items: [{ id: "one", name: "Tool record", state: "toString", phase: "constructor" }],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
const OPTIONS = { own: { label: "common:actions.done" } } satisfies EnumOptions<string>;
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name", meta: { defaultPin: "start" } }),
  HELPER.accessor((row): string => row.state, {
    id: "state",
    header: "State",
    meta: { valueType: { type: "enum", options: OPTIONS } },
  }),
  HELPER.accessor((row): string => row.phase, {
    id: "phase",
    header: "Phase",
    meta: { valueType: { type: "enum", options: OPTIONS } },
  }),
]);
let root: Root | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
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
  cache?.clear();
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real route/account/query ownership covers tools without passing ambient state through production props.
async function mountTools({
  memory = false,
  toolbar,
  settings,
  height,
}: {
  memory?: boolean;
  toolbar?: TenonTableProps<typeof DEFINITION>["toolbar"];
  settings?: TenonTableProps<typeof DEFINITION>["settings"];
  height?: TenonTableProps<typeof DEFINITION>["height"];
} = {}) {
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const request = vi.fn<(input: Input) => Promise<Page>>().mockResolvedValue(PAGE);
  function options(
    input: z.input<typeof DEFINITION.offsetInput>,
  ): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } {
    const normalized = DEFINITION.offsetInput.parse(input);
    return {
      queryKey: ["tool-rows", normalized],
      queryFn: () => request(normalized),
      placeholderData: keepPreviousData,
      staleTime: 1_000,
    };
  }
  const i18n = createI18n();
  let updateToolbar: (next: TenonTableProps<typeof DEFINITION>["toolbar"]) => void = () => {
    throw new Error("Expected mounted toolbar owner");
  };
  let current:
    | {
        table: TableSearchController<typeof DEFINITION>;
        query: ReturnType<
          typeof usePaginatedQuery<z.input<typeof DEFINITION.offsetInput>, Page, Error, Key>
        >;
      }
    | undefined;
  function PageView() {
    const [viewToolbar, setViewToolbar] = useState(toolbar);
    const table = useTableSearch(DEFINITION, { syncToUrl: !memory });
    const query = usePaginatedQuery(options, table.input);
    useEffect(() => {
      updateToolbar = setViewToolbar;
    }, []);
    useEffect(() => {
      current = { table, query };
    }, [table, query]);
    return (
      <TenonTable
        table={table}
        query={query}
        columns={COLUMNS}
        label="Tool rows"
        toolbar={viewToolbar}
        settings={settings}
        height={height}
        filterLabels={{
          state: {
            options: [
              { value: "own", label: "Wrong own" },
              { value: "toString", label: "Explicit string" },
              { value: "constructor", label: "Explicit constructor" },
            ],
          },
          phase: { options: [{ value: "toString", label: "Advanced string" }] },
        }}
      />
    );
  }
  const base = createRootRoute({
    component: () => (
      <div>
        <aside>
          <button id="outside" type="button">
            Outside
          </button>
        </aside>
        <main id={MAIN_CONTENT_ID}>
          <h1>Page heading</h1>
          <Outlet />
        </main>
      </div>
    ),
  });
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: { id: "tool-owner" } }),
    component: Outlet,
  });
  const route = createRoute({
    getParentRoute: () => app,
    path: "tools",
    validateSearch: createListSearchSchema(DEFINITION),
    component: PageView,
  });
  const other = createRoute({
    getParentRoute: () => app,
    path: "users",
    component: () => <p>Other page</p>,
  });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([route, other])]),
    history: createMemoryHistory({
      initialEntries: [`/tools${defaultStringifySearch({ q: "record", foreign: "kept" })}`],
    }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    ),
  );
  await waitForTools(() => expect(current?.query.isSuccess).toBe(true));
  function result() {
    if (!current) {
      throw new Error("Expected mounted tools");
    }
    return current;
  }
  return {
    container,
    router,
    i18n,
    request,
    queryClient,
    result,
    updateToolbar: (next: TenonTableProps<typeof DEFINITION>["toolbar"]) => updateToolbar(next),
  };
}

// Commit real Query/Router notifications before checking the public DOM and state.
async function waitForTools(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
// Operate the mounted native controls; missing controls fail explicitly instead of silently skipping an action.
async function clickControl(container: ParentNode, selector: string) {
  const control = container.querySelector(selector);
  if (!(control instanceof HTMLElement)) {
    throw new Error(`Expected ${selector}`);
  }
  await act(async () => control.click());
  return control;
}

it("uses own enum entries and explicit/raw fallbacks for legal prototype-named choices", async () => {
  expect(CHOICES).toHaveLength(4);
  expect(
    DEFINITION.offsetInput.parse({
      state: "__proto__",
      filter: {
        combinator: "and",
        rules: [{ field: "phase", operator: "=", value: "constructor" }],
      },
    }),
  ).toMatchObject({
    filter: { combinator: "and", rules: [{ field: "phase", operator: "=", value: "constructor" }] },
  });
  const fixture = await mountTools();
  expect(fixture.container.querySelector("tbody")?.textContent).toContain("toStringconstructor");
  await clickControl(fixture.container, 'button[aria-label^="Filter State"]');
  expect(
    Array.from(
      document.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]'),
      (node) => node.textContent,
    ),
  ).toStrictEqual(["State: All", "Done", "Explicit string", "__proto__", "Explicit constructor"]);
  const selected = Array.from(
    document.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]'),
  ).find((node) => node.textContent === "Explicit string");
  if (!(selected instanceof HTMLElement)) {
    throw new Error("Expected the fallback choice");
  }
  await act(async () => selected.click());
  await waitForTools(() => expect(fixture.result().table.search.state).toBe("toString"));
  expect(
    fixture.container.querySelector('button[aria-label="Filter State: Explicit string"]'),
  ).not.toBeNull();
  await act(async () =>
    document
      .querySelector('[role="menu"]')
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await clickControl(fixture.container, 'button[aria-label^="Filters"]');
  const builderTab =
    fixture.container.querySelector<HTMLButtonElement>('[role="tab"][data-value="builder"]') ??
    [...fixture.container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (tab) => tab.textContent === "Condition builder",
    );
  if (!builderTab) {
    throw new Error("Expected condition builder tab");
  }
  await act(async () => builderTab.click());
  await waitForTools(() =>
    expect(fixture.container.querySelector('button[title="Add rule"]')).not.toBeNull(),
  );
  const add = Array.from(fixture.container.querySelectorAll("button")).find(
    (node) => node.textContent?.trim() === "Add rule",
  );
  if (!add) {
    throw new Error("Expected Add rule");
  }
  await act(async () => add.click());
  const value = await clickControl(fixture.container, 'button[aria-label="Value"]');
  const popup = document.getElementById(value.getAttribute("aria-controls") ?? "");
  expect(
    Array.from(popup?.querySelectorAll('[role="option"]') ?? [], (node) => node.textContent),
  ).toStrictEqual(["Done", "Explicit string", "__proto__", "Explicit constructor"]);
});

it("bounds the existing scroll container from live main geometry with a floor and stable resize", async () => {
  let mainHeight = 600;
  let cardTop = 250;
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.id === MAIN_CONTENT_ID ? mainHeight : 0;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.id === MAIN_CONTENT_ID) {
      return new DOMRect(0, 100, 900, mainHeight);
    }
    if (this.getAttribute("aria-label") === "Tool rows" && this.tagName === "SECTION") {
      return new DOMRect(0, cardTop, 900, 400);
    }
    return new DOMRect();
  });
  const observers: { targets: Set<Element>; notify: () => void }[] = [];
  class GeometryObserver implements ResizeObserver {
    targets = new Set<Element>();
    callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
      observers.push({ targets: this.targets, notify: () => this.callback([], this) });
    }
    observe(target: Element) {
      this.targets.add(target);
    }
    unobserve(target: Element) {
      this.targets.delete(target);
    }
    disconnect() {
      this.targets.clear();
    }
  }
  vi.stubGlobal("ResizeObserver", GeometryObserver);
  const fixture = await mountTools();
  const main = fixture.container.querySelector("main");
  const card = fixture.container.querySelector('section[aria-label="Tool rows"]');
  if (!(main instanceof HTMLElement) || !(card instanceof HTMLElement)) {
    throw new Error("Expected native main/card");
  }
  expect(card.style.maxHeight).toBe("450px");
  main.style.paddingBottom = "24px";
  main.scrollTop = 30;
  await act(async () => {
    for (const observer of observers) {
      observer.notify();
    }
  });
  expect(card.style.maxHeight).toBe("396px");
  mainHeight = 200;
  cardTop = 280;
  await act(async () => {
    for (const observer of observers) {
      observer.notify();
    }
  });
  expect(card.style.maxHeight).toBe("320px");
  const scroll = fixture.container.querySelector('[data-slot="table-container"]');
  expect(scroll?.parentElement?.className).toContain("overflow-auto");
  expect(fixture.container.querySelector("thead")?.classList.contains("sticky")).toBe(true);
  expect(fixture.container.querySelector("thead th")?.classList.contains("z-30")).toBe(true);
  expect(
    fixture.container.querySelector('section[aria-label="Tool rows"] > [class*="border-t"]'),
  ).not.toBeNull();
  expect(
    observers.some(
      (observer) => observer.targets.has(main) && observer.targets.has(card.parentElement ?? card),
    ),
  ).toBe(true);
  const writes: MutationRecord[] = [];
  const mutations = new MutationObserver((records) => writes.push(...records));
  mutations.observe(card, { attributes: true, attributeFilter: ["style"] });
  await act(async () => {
    for (const observer of observers) {
      observer.notify();
      observer.notify();
    }
  });
  expect(writes).toHaveLength(0);
  mutations.disconnect();
});

it("keeps height auto and phone tables on natural page scrolling", async () => {
  const auto = await mountTools({ height: "auto" });
  expect(
    auto.container.querySelector('section[aria-label="Tool rows"]')?.getAttribute("style"),
  ).toBeNull();
  expect(auto.container.querySelector("thead")?.classList.contains("sticky")).toBe(false);
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  document.body.replaceChildren();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const phone = await mountTools();
  expect(
    phone.container.querySelector('section[aria-label="Tool rows"]')?.getAttribute("style"),
  ).toBeNull();
  expect(phone.container.querySelector("thead")?.classList.contains("sticky")).toBe(false);
  expect(
    phone.container.querySelector('[data-slot="table-container"]')?.parentElement?.className,
  ).not.toContain("overflow-auto");
});

it.each([false, true])(
  "maximizes the mounted composite, isolates app siblings while keeping portals and restores focus/overflow in memory=%s",
  async (memory) => {
    const fixture = await mountTools({ memory, toolbar: { tools: { fullscreen: true } } });
    const main = fixture.container.querySelector("main");
    const aside = fixture.container.querySelector("aside");
    if (!(main instanceof HTMLElement) || !(aside instanceof HTMLElement)) {
      throw new Error("Expected the app layout");
    }
    main.style.overflow = "auto";
    aside.setAttribute("inert", "kept");
    const portal = document.createElement("div");
    portal.setAttribute("role", "dialog");
    const portalButton = document.createElement("button");
    portalButton.textContent = "Portal action";
    portal.append(portalButton);
    document.body.append(portal);
    const before = fixture.router.state.location.href;
    const beforeSearch = fixture.result().table.search;
    const originalCell = fixture.container.querySelector("tbody td");
    const toggle = await clickControl(fixture.container, 'button[aria-label="Full screen"]');
    const card = fixture.container.querySelector('section[aria-label="Tool rows"]');
    const boundary = card?.parentElement;
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.querySelector("svg")?.classList.contains("text-primary")).toBe(true);
    expect(toggle.classList.contains("bg-secondary")).toBe(false);
    expect(toggle.classList.contains("aria-pressed:bg-(--brand-soft)")).toBe(false);
    expect(toggle.getAttribute("aria-label")).toBe("Exit full screen");
    expect(boundary?.classList.contains("fixed")).toBe(true);
    expect(boundary?.classList.contains("inset-(--float-gap)")).toBe(true);
    expect(main.style.overflow).toBe("hidden");
    expect(fixture.container.querySelector("h1")?.hasAttribute("inert")).toBe(true);
    expect(aside.getAttribute("inert")).toBe("kept");
    expect(portal.hasAttribute("inert")).toBe(false);
    await clickControl(fixture.container, 'button[aria-label="Filters"]');
    const editor = fixture.container.querySelector('section[aria-label="Filters"]');
    expect(boundary?.contains(editor)).toBe(true);
    expect(editor?.closest("[inert]")).toBeNull();
    await act(async () =>
      portalButton.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      ),
    );
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    const inner = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    inner.preventDefault();
    await act(async () => toggle.dispatchEvent(inner));
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    portal.remove();
    await act(async () =>
      toggle.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      ),
    );
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(main.style.overflow).toBe("auto");
    expect(fixture.container.querySelector("h1")?.hasAttribute("inert")).toBe(false);
    expect(aside.getAttribute("inert")).toBe("kept");
    expect(document.activeElement).toBe(toggle);
    expect(fixture.router.state.location.href).toBe(before);
    expect(fixture.result().table.search).toStrictEqual(beforeSearch);
    expect(fixture.container.querySelector("tbody td")).toBe(originalCell);
    expect(fixture.request).toHaveBeenCalledOnce();
    expect(localStorage.length).toBe(0);
  },
);

it("lets real settings dialog and keyword disclosure consume Escape before exiting fullscreen", async () => {
  const fixture = await mountTools({ toolbar: { tools: { fullscreen: true } } });
  const toggle = await clickControl(fixture.container, 'button[aria-label="Full screen"]');
  await clickControl(fixture.container, 'button[aria-label="Settings"]');
  const dialog = document.querySelector('[role="dialog"]');
  if (!(dialog instanceof HTMLElement)) {
    throw new Error("Expected the native settings dialog");
  }
  await act(async () =>
    dialog.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await waitForTools(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  const search = await clickControl(fixture.container, 'button[aria-label^="Show search"]');
  const input = fixture.container.querySelector('input[type="search"]');
  if (!(input instanceof HTMLElement)) {
    throw new Error("Expected mounted keyword input");
  }
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(search.getAttribute("aria-expanded")).toBe("false");
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  await act(async () =>
    toggle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
});

it("wraps reverse Tab from the programmatically focused Advanced section inside fullscreen", async () => {
  const fixture = await mountTools({ toolbar: { tools: { fullscreen: true } } });
  await clickControl(fixture.container, 'button[aria-label="Full screen"]');
  await clickControl(fixture.container, 'button[aria-label="Filters"]');
  const editor = fixture.container.querySelector('section[aria-label="Filters"]');
  const last = fixture.container.querySelector('button[aria-label="Rows per page"]');
  if (!(editor instanceof HTMLElement) || !(last instanceof HTMLElement)) {
    throw new Error("Expected fullscreen editor and final control");
  }
  expect(editor.tabIndex).toBe(-1);
  expect(document.activeElement).toBe(editor);
  const reverse = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => editor.dispatchEvent(reverse));
  expect(document.activeElement).toBe(last);
  expect(reverse.defaultPrevented).toBe(true);
});

const FULLSCREEN_COMPLETIONS = ["toggle", "unmount"] as const;
it.each(FULLSCREEN_COMPLETIONS)(
  "restores existing overflow longhands and priorities after fullscreen %s",
  async (completion) => {
    expect(FULLSCREEN_COMPLETIONS).toHaveLength(2);
    const fixture = await mountTools({ toolbar: { tools: { fullscreen: true } } });
    const main = fixture.container.querySelector("main");
    if (!(main instanceof HTMLElement)) {
      throw new Error("Expected the app main");
    }
    main.style.setProperty("overflow-y", "auto", "important");
    main.style.setProperty("color", "red");
    const setProperty = main.style.setProperty.bind(main.style);
    // jsdom keeps overridden longhands; Chromium's observed shorthand replacement removes them.
    vi.spyOn(main.style, "setProperty").mockImplementation((property, value, priority) => {
      if (property === "overflow") {
        main.style.removeProperty("overflow-x");
        main.style.removeProperty("overflow-y");
      }
      setProperty(property, value, priority);
    });
    const toggle = await clickControl(fixture.container, 'button[aria-label="Full screen"]');
    if (completion === "unmount") {
      await act(async () => root?.unmount());
      root = undefined;
    } else {
      await act(async () => toggle.click());
    }
    expect(main.style.getPropertyValue("overflow-y")).toBe("auto");
    expect(main.style.getPropertyPriority("overflow-y")).toBe("important");
    expect(main.style.getPropertyValue("overflow-x")).toBe("");
    expect(main.style.getPropertyValue("color")).toBe("red");
  },
);

const SCROLL_COMPLETIONS = ["toggle", "hide"] as const;
it.each(SCROLL_COMPLETIONS)(
  "restores pre-toggle main scroll after fullscreen %s",
  async (completion) => {
    expect(SCROLL_COMPLETIONS).toHaveLength(2);
    const fixture = await mountTools({ toolbar: { tools: { fullscreen: true } } });
    const main = fixture.container.querySelector("main");
    if (!(main instanceof HTMLElement)) {
      throw new Error("Expected retained main");
    }
    main.scrollTop = 100;
    const toggle = await clickControl(fixture.container, 'button[aria-label="Full screen"]');
    // The real phone browser clamps main after the fixed composite leaves normal flow.
    main.scrollTop = 0;
    if (completion === "hide") {
      await act(async () => fixture.updateToolbar({ tools: { fullscreen: false } }));
    } else {
      await act(async () => toggle.click());
    }
    expect(main.scrollTop).toBe(100);
  },
);

it("captures, locks and restores the actual layout scroll owner without changing main or query", async () => {
  const fixture = await mountTools({ toolbar: { tools: { fullscreen: true } } });
  const main = fixture.container.querySelector<HTMLElement>("main");
  const owner = main?.parentElement;
  if (!main || !owner) {
    throw new Error("Expected retained layout owner");
  }
  owner.dataset.scrollRestorationId = MAIN_CONTENT_ID;
  owner.scrollTop = 160;
  main.scrollTop = 8;
  const before = fixture.result().table.search;
  const toggle = await clickControl(fixture.container, 'button[aria-label="Full screen"]');
  expect(owner.style.overflow).toBe("hidden");
  expect(main.style.overflow).toBe("");
  owner.scrollTop = 0;
  await act(async () => toggle.click());
  expect(owner.scrollTop).toBe(160);
  expect(main.scrollTop).toBe(8);
  expect(fixture.result().table.search).toStrictEqual(before);
});

it("leaves a new route's main scroll untouched when the fullscreen owner unmounts", async () => {
  const fixture = await mountTools({ toolbar: { tools: { fullscreen: true } } });
  const main = fixture.container.querySelector("main");
  if (!(main instanceof HTMLElement)) {
    throw new Error("Expected retained app main");
  }
  main.scrollTop = 100;
  await clickControl(fixture.container, 'button[aria-label="Full screen"]');
  main.scrollTop = 0;
  await act(async () => {
    const navigation = fixture.router.navigate({ to: "/users" });
    main.scrollTop = 240;
    await navigation;
  });
  expect(fixture.container.querySelector("main")).toBe(main);
  expect(main.textContent).toContain("Other page");
  expect(main.scrollTop).toBe(240);
  expect(main.style.getPropertyValue("overflow")).toBe("");
});

it("keeps phone fullscreen internally scrollable, cycles keyboard focus and cleans up on unmount", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const fixture = await mountTools({ toolbar: { tools: { fullscreen: true } } });
  const toggle = await clickControl(fixture.container, 'button[aria-label="Full screen"]');
  const main = fixture.container.querySelector("main");
  const outside = fixture.container.querySelector("aside");
  const card = fixture.container.querySelector('section[aria-label="Tool rows"]');
  expect(card?.getAttribute("style")).toBeNull();
  expect(fixture.container.querySelector("thead")?.classList.contains("sticky")).toBe(true);
  expect(
    fixture.container.querySelector('[data-slot="table-container"]')?.parentElement?.className,
  ).toContain("overflow-auto");
  const last = fixture.container.querySelector(
    `button[aria-label="${fixture.i18n.t("lists.perPage")}"]`,
  );
  const first = fixture.container.querySelector('button[aria-label^="Show search"]');
  if (!(last instanceof HTMLElement) || !(first instanceof HTMLElement)) {
    throw new Error("Expected the focus boundaries");
  }
  await act(async () => {
    last.focus();
    last.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
    );
  });
  expect(document.activeElement).toBe(first);
  await act(async () =>
    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }),
    ),
  );
  expect(document.activeElement).toBe(last);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  await act(async () => root?.unmount());
  root = undefined;
  expect(main?.style.overflow).toBe("");
  expect(outside?.hasAttribute("inert")).toBe(false);
});

it("shows default tools after extra content with translated names and honors every visibility flag", async () => {
  const fixture = await mountTools({
    toolbar: { extra: <button type="button">Extra action</button> },
  });
  const group = fixture.container.querySelector('fieldset[aria-label="Table view tools"]');
  expect(
    Array.from(group?.querySelectorAll("button") ?? [], (node) => node.getAttribute("aria-label")),
  ).toStrictEqual(["Refresh", "Settings"]);
  const extra = Array.from(fixture.container.querySelectorAll("button")).find(
    (node) => node.textContent === "Extra action",
  );
  expect(
    Boolean(
      extra && group && extra.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);
  await act(async () => {
    await fixture.i18n.changeLanguage("zh-CN");
  });
  const chinese = fixture.container.querySelector('fieldset[aria-label="表格视图工具"]');
  expect(
    Array.from(chinese?.querySelectorAll("button") ?? [], (node) =>
      node.getAttribute("aria-label"),
    ),
  ).toStrictEqual(["刷新", "设置"]);
  const variants = [
    { toolbar: { tools: { refresh: false } }, expected: ["Settings"] },
    { toolbar: { tools: { settings: false } }, expected: ["Refresh"] },
    {
      toolbar: { tools: { fullscreen: true } },
      expected: ["Refresh", "Settings", "Full screen"],
    },
    {
      toolbar: { tools: { refresh: false, settings: false, fullscreen: false } },
      expected: [],
    },
    { toolbar: false, expected: [] },
  ] satisfies { toolbar: TenonTableProps<typeof DEFINITION>["toolbar"]; expected: string[] }[];
  expect(variants).toHaveLength(5);
  for (const variant of variants) {
    await act(async () => root?.unmount());
    root = undefined;
    cache?.clear();
    document.body.replaceChildren();
    const next = await mountTools({ toolbar: variant.toolbar });
    const tools = next.container.querySelector('fieldset[aria-label="Table view tools"]');
    expect(
      Array.from(tools?.querySelectorAll("button") ?? [], (node) =>
        node.getAttribute("aria-label"),
      ),
    ).toStrictEqual(variant.expected);
  }
});

it("saves density through Settings and resets every draft preference without query or URL changes", async () => {
  const fixture = await mountTools({ memory: true });
  const href = fixture.router.state.location.href;
  const state = fixture.result().table.search;
  const table = fixture.container.querySelector("table");
  expect(table?.getAttribute("data-density")).toBe("standard");
  const levels = [
    { label: "Compact", value: "compact", padding: "py-2" },
    { label: "Comfortable", value: "comfortable", padding: "py-4" },
    { label: "Standard", value: "standard", padding: "py-3" },
  ];
  expect(levels).toHaveLength(3);
  for (const level of levels) {
    await clickControl(fixture.container, 'button[aria-label="Settings"]');
    const option = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (node) => node.textContent === level.label,
    );
    const save = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (node) => node.textContent === "Save",
    );
    if (!option || !save) {
      throw new Error(`Expected ${level.label} and Save`);
    }
    await act(async () => option.click());
    await act(async () => save.click());
    await waitForTools(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(table?.getAttribute("data-density")).toBe(level.value);
    expect(fixture.container.querySelector("tbody td")?.classList.contains(level.padding)).toBe(
      true,
    );
  }
  await clickControl(fixture.container, 'button[aria-label="Settings"]');
  const comfortable = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) => node.textContent === "Comfortable",
  );
  const reset = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) => node.textContent === "Reset to default",
  );
  const save = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) => node.textContent === "Save",
  );
  if (!comfortable || !reset || !save) {
    throw new Error("Expected Settings draft controls");
  }
  await act(async () => comfortable.click());
  expect(table?.getAttribute("data-density")).toBe("standard");
  await act(async () => reset.click());
  expect(save.disabled).toBe(true);
  expect(table?.getAttribute("data-density")).toBe("standard");
  expect(fixture.request).toHaveBeenCalledOnce();
  expect(fixture.result().table.search).toStrictEqual(state);
  expect(fixture.router.state.location.href).toBe(href);
  expect(localStorage.length).toBe(0);
});
