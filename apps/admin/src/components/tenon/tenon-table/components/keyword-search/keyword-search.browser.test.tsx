import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useMatch,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { toListInput } from "../../utils/list-input.util.ts";
import { createListSearchSchema } from "../../utils/list-search.util.ts";
import { KeywordSearch } from "./keyword-search.tsx";

const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    status: z.enum(["draft", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    code: z.enum(["", "all"]),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    rank: { valueType: VALUE_TYPES.NUMBER, search: true },
    code: { valueType: VALUE_TYPES.ENUM, search: true },
  },
  defaultSort: "title",
  defaultPageSize: 50,
});
const SEARCH_SCHEMA = createListSearchSchema(DEFINITION);
// The keyword waits this long after the last edit before it reaches the list.
const DEBOUNCE_MS = 300;
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

afterEach(() => {
  queryClient.clear();
  vi.useRealTimers();
});

// The disclosure button's name changes with its state and keyword; Clear search is separate.
const trigger = page.getByRole("button", { name: /^(Show|Hide) search/ });
const keyword = page.getByRole("searchbox", { name: "Search" });
// The collapsed input is inert and hidden from assistive technology, so only this locator finds it.
const hiddenKeyword = page.getByRole("searchbox", { name: "Search", includeHidden: true });
const clear = page.getByRole("button", { name: "Clear search" });

// The trigger's glyphs are decorative and hidden, so no role locator reaches them.
function glyphs() {
  return [...trigger.element().querySelectorAll("svg")];
}

// Mount the real control under a parent route and real cache, independently of Users.
async function renderKeywordSearch() {
  setCachedAccount(queryClient, {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    name: "Admin",
    email: "admin@example.test",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    preferences: DEFAULT_APPEARANCE,
  });
  const change = vi.fn<(value: string) => void>();
  const read = vi.fn<
    (
      input: z.output<typeof DEFINITION.offsetInput>,
    ) => Promise<z.output<typeof DEFINITION.offsetOutput>>
  >(
    async (input) =>
      ({
        items: [
          {
            id: "record-1",
            title: input.q ?? "All records",
            status: "ready",
            enabled: false,
            rank: 0,
            code: "",
          },
        ],
        pagination: {
          page: input.page,
          pageSize: input.pageSize,
          total: 1,
          pageCount: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      }) satisfies z.output<typeof DEFINITION.offsetOutput>,
  );

  // Exercise existing schema/input inference without pretending the future controller exists.
  function ParentList() {
    const owner = useMatch({ strict: false });
    const search = SEARCH_SCHEMA.parse(owner.search);
    const input = toListInput(search, DEFINITION);
    const result = useQuery({ queryKey: ["keyword-fixture", input], queryFn: () => read(input) });
    expectTypeOf(search.status).toEqualTypeOf<
      "draft" | "ready" | readonly ("draft" | "ready")[] | undefined
    >();
    expectTypeOf(input.sort).toEqualTypeOf<"title" | "-title">();
    expectTypeOf(search.enabled).toEqualTypeOf<boolean | undefined>();
    expectTypeOf(result.data).toEqualTypeOf<z.output<typeof DEFINITION.offsetOutput> | undefined>();
    expectTypeOf(result.error).toEqualTypeOf<Error | null>();
    return (
      <>
        <KeywordSearch value={search.q ?? ""} onChange={change} />
        <output aria-label="First title">{result.data?.items[0]?.title}</output>
        <Outlet />
      </>
    );
  }

  const rootRoute = createRootRoute();
  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "records",
    validateSearch: SEARCH_SCHEMA,
    component: ParentList,
  });
  const childRoute = createRoute({ getParentRoute: () => parentRoute, path: "$id" });
  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({
      initialEntries: [
        "/records/one?q=Alpha&status=ready&enabled=false&rank=0&code=&childTab=activity#details",
      ],
    }),
    scrollRestoration: false,
  });
  await router.load();
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  // The Router renders the list page once its first load resolves.
  await expect.element(trigger).toBeVisible();
  return { router, change, read, container: screen.container };
}

it("mounts the parent list with synthetic defaults and debounces the real keyword control", async () => {
  const { read, change } = await renderKeywordSearch();
  await expect
    .element(page.getByRole("status", { name: "First title" }))
    .toHaveTextContent("Alpha");
  expect(read).toHaveBeenCalledExactlyOnceWith({
    page: 1,
    pageSize: 50,
    sort: "title",
    q: "Alpha",
    pagination: "offset",
    filter: {
      combinator: "and",
      rules: [
        { field: "status", operator: "in", value: ["ready"] },
        { field: "enabled", operator: "=", value: false },
        { field: "rank", operator: "=", value: 0 },
        { field: "code", operator: "in", value: [""] },
      ],
    },
  });
  await userEvent.click(trigger);
  // React renders a timer's update in a later task, so a controlled clock stopped just short of the
  // deadline cannot show that nothing is pending. Real time can: the keyword arrives no sooner than
  // the debounce after the edit.
  const changedAt: number[] = [];
  change.mockImplementation(() => changedAt.push(performance.now()));
  // Timed at the input event itself, after the fill's round trip to the browser.
  let typedAt = Number.POSITIVE_INFINITY;
  keyword.element().addEventListener("input", () => {
    typedAt = performance.now();
  });
  await userEvent.fill(keyword, "Beta");
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("Beta");
  expect((changedAt[0] ?? 0) - typedAt).toBeGreaterThanOrEqual(DEBOUNCE_MS);
});

it("retires an uncommitted keyword when navigation changes its URL ownership", async () => {
  const { router, change } = await renderKeywordSearch();
  await userEvent.click(trigger);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(keyword, "Uncommitted");
  await router.navigate({
    to: ".",
    unsafeRelative: "path",
    search: true,
    hash: "other",
    state: true,
    replace: true,
    resetScroll: false,
  });
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  await expect.element(keyword).toHaveValue("Alpha");
  expect(router.state.location.pathname).toBe("/records/one");
  expect(router.state.location.hash).toBe("other");
  expect(change).not.toHaveBeenCalled();
});

it("discloses the retained active keyword with focus without submitting or rereading", async () => {
  const { read, change } = await renderKeywordSearch();
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(trigger).toHaveAccessibleName("Show search (active: Alpha)");
  expect(trigger.element().getAttribute("aria-controls")).toBe(hiddenKeyword.element().id);
  // Reduced motion stops the glyph's colour transition.
  expect(getComputedStyle(glyphs()[0] ?? document.body).transitionProperty).toBe("none");
  // Collapsed, the input is hidden from assistive technology and out of the Tab order.
  await expect.element(keyword).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("status", { name: "First title" }));
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.element(trigger).toHaveFocus();
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.element(trigger).not.toHaveFocus();
  await expect.element(hiddenKeyword).not.toHaveFocus();
  await expect
    .element(page.getByRole("button", { name: "Clear search", includeHidden: true }))
    .not.toHaveFocus();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(trigger);
  await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
  await expect.element(keyword).toHaveFocus();
  await expect.element(keyword).toHaveValue("Alpha");
  // A submit or reread would come through the keyword debounce, so check past it.
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  expect(read).toHaveBeenCalledOnce();
  expect(change).not.toHaveBeenCalled();
});

it("keeps the standalone input outside Form presentation", async () => {
  await renderKeywordSearch();
  await userEvent.click(trigger);
  await expect.element(keyword).toBeVisible();
  expect(keyword.element().closest("[data-form-presentation]")).toBeNull();
});

it("adds an expanded collapse mark while keeping the same outline glyph and independent Clear", async () => {
  const { change, router } = await renderKeywordSearch();
  const outline = glyphs()[0]?.querySelector("path")?.getAttribute("d");
  expect(outline).toBeTruthy();
  expect(glyphs()).toHaveLength(1);
  await userEvent.click(trigger);
  await expect.element(trigger).toHaveAccessibleName("Hide search (active: Alpha)");
  expect(glyphs()).toHaveLength(2);
  expect(glyphs()[1]?.getAttribute("aria-hidden")).toBe("true");
  await userEvent.click(trigger);
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(hiddenKeyword).toHaveValue("Alpha");
  expect(glyphs()).toHaveLength(1);
  expect(change).not.toHaveBeenCalled();
  await userEvent.click(trigger);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(clear);
  expect(glyphs()[0]?.querySelector("path")?.getAttribute("d")).toBe(outline);
  await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
  await expect.element(keyword).toHaveValue("");
  await expect.element(keyword).toHaveFocus();
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  vi.useRealTimers();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("");
  await router.navigate({
    href: "/records/one?status=ready&enabled=false&rank=0&code=&childTab=activity#details",
  });
  await expect.element(trigger).toHaveAccessibleName("Hide search");
  expect(glyphs()[0]?.querySelector("path")?.getAttribute("d")).toBe(outline);
});

it("names a trimmed pending keyword and retains the committed keyword while clearing", async () => {
  const { change } = await renderKeywordSearch();
  await userEvent.click(trigger);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(keyword, " Pending ");
  await userEvent.click(trigger);
  await expect.element(trigger).toHaveAccessibleName("Show search (active: Pending)");
  await expect.element(hiddenKeyword).toHaveValue(" Pending ");
  expect(change).not.toHaveBeenCalled();
  await userEvent.click(trigger);
  await userEvent.fill(keyword, "  ");
  await userEvent.click(trigger);
  await expect.element(trigger).toHaveAccessibleName("Show search (active: Alpha)");
  expect(change).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  vi.useRealTimers();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("  ");
});

it("reverses disclosure without replacing its pending input or restarting its debounce", async () => {
  const { change } = await renderKeywordSearch();
  await userEvent.click(trigger);
  const input = keyword.element();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(keyword, "Pending");
  await vi.advanceTimersByTimeAsync(100);
  await userEvent.click(trigger);
  await expect.element(keyword).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
  await userEvent.click(trigger);
  await expect.element(keyword).toHaveFocus();
  expect(keyword.element()).toBe(input);
  await expect.element(keyword).toHaveValue("Pending");
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 101);
  expect(change).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("Pending");
});

it("keeps the same draft and debounce alive while collapsed", async () => {
  const { change } = await renderKeywordSearch();
  await userEvent.click(trigger);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(keyword, "Beta");
  await vi.advanceTimersByTimeAsync(200);
  await userEvent.click(trigger);
  await expect.element(keyword).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
  expect(change).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 200);
  vi.useRealTimers();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("Beta");
  await userEvent.click(trigger);
  await expect.element(keyword).toHaveValue("Beta");
  await expect.element(keyword).toHaveFocus();
});

it("ignores composing Escape, collapses without native clearing and keeps Clear open with input focus", async () => {
  const { change, container } = await renderKeywordSearch();
  await userEvent.click(trigger);
  await expect.element(keyword).toHaveFocus();
  // Record whether the input left each Escape to the browser, on the React root after React's own
  // handlers. A real input method consumes its own Escape; a CDP key event has none behind it, so
  // after recording, the composing Escape is kept from the search input's native clearing.
  const escapes: { isComposing: boolean; defaultPrevented: boolean }[] = [];
  container.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      escapes.push({ isComposing: event.isComposing, defaultPrevented: event.defaultPrevented });
      if (event.isComposing) {
        event.preventDefault();
      }
    }
  });
  // Chromium composes through its input method API, as a Pinyin or Kana input method does; the
  // input method's Escape arrives while the text is still composing.
  const session = cdp();
  await userEvent.keyboard("{End}");
  await session.send("Input.imeSetComposition", { text: "b", selectionStart: 1, selectionEnd: 1 });
  await expect.element(keyword).toHaveValue("Alphab");
  const keyEvents: ("rawKeyDown" | "keyUp")[] = ["rawKeyDown", "keyUp"];
  for (const type of keyEvents) {
    await session.send("Input.dispatchKeyEvent", {
      type,
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 229,
    });
  }
  expect(escapes).toStrictEqual([{ isComposing: true, defaultPrevented: false }]);
  await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
  // The input method cancels its composition, leaving the committed keyword.
  await session.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
  await expect.element(keyword).toHaveValue("Alpha");
  // Chromium clears a search input on Escape unless the page prevents it.
  await userEvent.keyboard("{Escape}");
  expect(escapes).toHaveLength(2);
  expect(escapes[1]).toStrictEqual({ isComposing: false, defaultPrevented: true });
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(trigger).toHaveFocus();
  await expect.element(hiddenKeyword).toHaveValue("Alpha");
  expect(change).not.toHaveBeenCalled();
  await userEvent.click(trigger);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(clear);
  await expect.element(keyword).toHaveValue("");
  await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
  await expect.element(keyword).toHaveFocus();
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  vi.useRealTimers();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("");
});
