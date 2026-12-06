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
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, filter: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, filter: true },
    rank: { valueType: VALUE_TYPES.NUMBER, filter: true },
    code: { valueType: VALUE_TYPES.ENUM, filter: true },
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
async function renderKeywordSearch(
  url = "/records/one?q=Alpha&status=ready&enabled=false&rank=0&code=&childTab=activity#details",
) {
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
      initialEntries: [url],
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
  await expect.element(hiddenKeyword).toBeInTheDocument();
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

it("opens with a loaded keyword without taking focus and stays open while typing empties it", async () => {
  const { read, change } = await renderKeywordSearch();
  await expect.element(keyword).toBeVisible();
  await expect.element(keyword).toHaveValue("Alpha");
  await expect.element(keyword).not.toHaveFocus();
  // The open field carries its own magnifier; the trigger shows only while collapsed.
  await expect.element(trigger).not.toBeInTheDocument();
  await userEvent.click(keyword);
  await userEvent.clear(keyword);
  await expect.element(keyword).toHaveValue("");
  await expect.element(keyword).toHaveFocus();
  await expect.element(trigger).not.toBeInTheDocument();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("");
  expect(read).toHaveBeenCalledOnce();
});

it("shows the trigger only while collapsed and opens a focused field without submitting or rereading", async () => {
  const { read, change } = await renderKeywordSearch("/records/one#details");
  await expect.element(trigger).toHaveAccessibleName("Show search");
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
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
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(trigger);
  await expect.element(keyword).toHaveFocus();
  await expect.element(trigger).not.toBeInTheDocument();
  // A submit or reread would come through the keyword debounce, so check past it.
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  expect(read).toHaveBeenCalledOnce();
  expect(change).not.toHaveBeenCalled();
});

it("collapses on blur only while the draft is empty", async () => {
  const { change } = await renderKeywordSearch("/records/one#details");
  const outside = page.getByRole("status", { name: "First title" });
  await userEvent.click(trigger);
  await expect.element(keyword).toHaveFocus();
  await userEvent.click(outside);
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(keyword).not.toBeInTheDocument();
  await expect.element(trigger).not.toHaveFocus();
  await userEvent.click(trigger);
  await userEvent.fill(keyword, "Beta");
  await userEvent.click(outside);
  await expect.element(keyword).toBeVisible();
  await expect.element(keyword).toHaveValue("Beta");
  await expect.element(trigger).not.toBeInTheDocument();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("Beta");
});

it("collapses an unfocused field when its keyword clears from outside, and keeps a focused one open", async () => {
  const { router } = await renderKeywordSearch();
  await expect.element(keyword).toBeVisible();
  // ListEmpty's Clear filters or a navigation removes the keyword without touching the field.
  await router.navigate({ href: "/records/one?status=ready#details" });
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(keyword).not.toBeInTheDocument();
  // A typed draft keeps the field open past blur; the outside clear retires it.
  await userEvent.click(trigger);
  await userEvent.fill(keyword, "Beta");
  await userEvent.click(page.getByRole("status", { name: "First title" }));
  await expect.element(keyword).toHaveValue("Beta");
  await router.navigate({ href: "/records/one?status=ready&childTab=activity#details" });
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await router.navigate({ href: "/records/one?q=Gamma#details" });
  await userEvent.click(keyword);
  await router.navigate({ href: "/records/one#details" });
  await expect.element(keyword).toHaveValue("");
  await expect.element(keyword).toHaveFocus();
  await expect.element(trigger).not.toBeInTheDocument();
});

it("keeps the standalone input outside Form presentation", async () => {
  await renderKeywordSearch();
  await expect.element(keyword).toBeVisible();
  expect(keyword.element().closest("[data-form-presentation]")).toBeNull();
});

it("clears and collapses with Clear, focusing the trigger while the empty keyword waits for the debounce", async () => {
  const { change, router } = await renderKeywordSearch();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(clear);
  await expect.element(trigger).toHaveFocus();
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(hiddenKeyword).toHaveValue("");
  // While the clear is debouncing, the trigger still names the committed keyword.
  await expect.element(trigger).toHaveAccessibleName("Show search (active: Alpha)");
  expect(glyphs()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
  expect(change).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("");
  await router.navigate({
    href: "/records/one?status=ready&enabled=false&rank=0&code=&childTab=activity#details",
  });
  await expect.element(trigger).toHaveAccessibleName("Show search");
});

it("reopens without replacing its pending input or restarting its debounce", async () => {
  const { change } = await renderKeywordSearch();
  const input = keyword.element();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(clear);
  await vi.advanceTimersByTimeAsync(100);
  await expect.element(keyword).not.toBeInTheDocument();
  await userEvent.click(trigger);
  await expect.element(keyword).toHaveFocus();
  expect(keyword.element()).toBe(input);
  await expect.element(keyword).toHaveValue("");
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 101);
  expect(change).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("");
});

it("ignores composing Escape, clears a draft on Escape, then collapses to the trigger without native clearing", async () => {
  const { change, container } = await renderKeywordSearch();
  await userEvent.click(keyword);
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
  await expect.element(keyword).toBeVisible();
  // The input method cancels its composition, leaving the committed keyword.
  await session.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
  await expect.element(keyword).toHaveValue("Alpha");
  // Chromium clears a search input on Escape unless the page prevents it.
  await userEvent.keyboard("{Escape}");
  expect(escapes[1]).toStrictEqual({ isComposing: false, defaultPrevented: true });
  await expect.element(keyword).toHaveValue("");
  await expect.element(keyword).toHaveFocus();
  await expect.element(trigger).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  expect(escapes).toHaveLength(3);
  expect(escapes[2]).toStrictEqual({ isComposing: false, defaultPrevented: true });
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(trigger).toHaveFocus();
  await expect.element(hiddenKeyword).toHaveValue("");
  await expect.poll(() => change).toHaveBeenCalledExactlyOnceWith("");
});
