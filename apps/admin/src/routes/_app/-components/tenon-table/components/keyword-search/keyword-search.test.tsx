// @vitest-environment jsdom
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
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { toListInput } from "#/routes/_app/-utils/list-input.util.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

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

let root: Root | undefined;
let queryClient: QueryClient | undefined;

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  queryClient?.clear();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Mount the real control under a parent route and real cache, independently of Users.
async function mountKeywordSearch() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient = cache;
  setCachedAccount(cache, {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    name: "Admin",
    email: "admin@example.test",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    appearance: DEFAULT_APPEARANCE,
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
        <output>{result.data?.items[0]?.title}</output>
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <QueryClientProvider client={cache}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const input = container.querySelector("input");
  const trigger = container.querySelector("button[aria-controls]");
  if (!input || !(trigger instanceof HTMLButtonElement)) {
    throw new Error("Expected a mounted keyword input and disclosure trigger");
  }
  return { container, input, trigger, router, change, read };
}

// Native input events update React's controlled field without a rendering dependency.
function typeKeyword(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Expected the native input value setter");
  }
  descriptor.set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

it("mounts the parent list with synthetic defaults and debounces the real keyword control", async () => {
  const { container, input, trigger, read, change } = await mountKeywordSearch();
  expect(container.querySelector("output")?.textContent).toBe("Alpha");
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
  await act(async () => trigger.click());
  vi.useFakeTimers();
  await act(async () => typeKeyword(input, "Beta"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(299);
  });
  expect(change).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(change).toHaveBeenCalledExactlyOnceWith("Beta");
});

it("retires an uncommitted keyword when navigation changes its URL ownership", async () => {
  const { input, trigger, router, change } = await mountKeywordSearch();
  await act(async () => trigger.click());
  vi.useFakeTimers();
  await act(async () => typeKeyword(input, "Uncommitted"));
  await act(async () => {
    await router.navigate({
      to: ".",
      unsafeRelative: "path",
      search: true,
      hash: "other",
      state: true,
      replace: true,
      resetScroll: false,
    });
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
  expect(input.value).toBe("Alpha");
  expect(router.state.location.pathname).toBe("/records/one");
  expect(router.state.location.hash).toBe("other");
  expect(change).not.toHaveBeenCalled();
});

it("discloses the retained active keyword with focus without submitting or rereading", async () => {
  const { input, trigger, read, change } = await mountKeywordSearch();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(trigger.getAttribute("aria-controls")).toBe(input.id);
  expect(trigger.getAttribute("aria-label")).toBe("Show search (active: Alpha)");
  expect(trigger.querySelector("svg")?.classList.contains("text-primary")).toBe(true);
  expect(trigger.querySelector("svg")?.classList.contains("duration-150")).toBe(true);
  expect(trigger.querySelector("svg")?.classList.contains("motion-reduce:transition-none")).toBe(
    true,
  );
  expect(trigger.classList.contains("bg-secondary")).toBe(false);
  expect(input.closest("[inert]")).not.toBeNull();
  await act(async () => trigger.click());
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(trigger.querySelector("svg")?.classList.contains("text-primary")).toBe(true);
  expect(trigger.classList.contains("aria-expanded:bg-(--brand-soft)")).toBe(false);
  expect(input.closest("[inert]")).toBeNull();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("Alpha");
  expect(read).toHaveBeenCalledOnce();
  expect(change).not.toHaveBeenCalled();
});

it("uses a compact standalone input with the generated default size and native clear button", async () => {
  const { input, trigger, container } = await mountKeywordSearch();
  await act(async () => trigger.click());
  expect(input.closest("[data-form-presentation]")).toBeNull();
  expect(input.hasAttribute("data-form-has-accessory")).toBe(false);
  expect(input.classList.contains("h-8")).toBe(true);
  expect(input.classList.contains("h-10")).toBe(false);
  expect(input.classList.contains("border-input")).toBe(true);
  expect(input.classList.contains("rounded-lg")).toBe(true);
  expect(input.classList.contains("pr-8")).toBe(true);
  expect(input.classList.contains("pointer-coarse:pr-[max(44px,2rem)]")).toBe(true);
  expect(input.closest('[aria-hidden="false"]')?.classList.contains("w-[calc(15rem+12px)]")).toBe(
    true,
  );
  const clear = container.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');
  expect(clear?.hasAttribute("data-form-accessory")).toBe(false);
  expect(clear?.classList.contains("size-8")).toBe(true);
  expect(clear?.classList.contains("size-10")).toBe(false);
});

it("adds an expanded collapse mark while keeping the same outline glyph and independent Clear", async () => {
  const { input, trigger, container, change, router } = await mountKeywordSearch();
  const outline = trigger.querySelector("svg path")?.getAttribute("d");
  expect(outline).toBeTruthy();
  expect(trigger.querySelectorAll("svg")).toHaveLength(1);
  await act(async () => trigger.click());
  expect(trigger.querySelectorAll("svg")).toHaveLength(2);
  expect(trigger.querySelectorAll("svg")[1]?.getAttribute("aria-hidden")).toBe("true");
  expect(trigger.getAttribute("aria-label")).toBe("Hide search (active: Alpha)");
  await act(async () => trigger.click());
  expect(input.value).toBe("Alpha");
  expect(trigger.querySelectorAll("svg")).toHaveLength(1);
  expect(change).not.toHaveBeenCalled();
  await act(async () => trigger.click());
  const clear = container.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');
  if (!clear) {
    throw new Error("Expected independent keyword Clear");
  }
  vi.useFakeTimers();
  await act(async () => clear.click());
  expect(trigger.querySelector("svg path")?.getAttribute("d")).toBe(outline);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(input.value).toBe("");
  expect(document.activeElement).toBe(input);
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(change).toHaveBeenCalledExactlyOnceWith("");
  await act(async () => {
    await router.navigate({
      href: "/records/one?status=ready&enabled=false&rank=0&code=&childTab=activity#details",
    });
  });
  expect(trigger.getAttribute("aria-label")).toBe("Hide search");
  expect(trigger.querySelector("svg path")?.getAttribute("d")).toBe(outline);
});

it("names a trimmed pending keyword and retains the committed keyword while clearing", async () => {
  const { input, trigger, change } = await mountKeywordSearch();
  await act(async () => trigger.click());
  vi.useFakeTimers();
  await act(async () => typeKeyword(input, " Pending "));
  await act(async () => trigger.click());
  expect(trigger.getAttribute("aria-label")).toBe("Show search (active: Pending)");
  expect(input.value).toBe(" Pending ");
  expect(change).not.toHaveBeenCalled();
  await act(async () => trigger.click());
  await act(async () => typeKeyword(input, "  "));
  await act(async () => trigger.click());
  expect(trigger.getAttribute("aria-label")).toBe("Show search (active: Alpha)");
  expect(change).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(change).toHaveBeenCalledExactlyOnceWith("  ");
});

it("reverses disclosure without replacing its pending input or restarting its debounce", async () => {
  const { container, input, trigger, change } = await mountKeywordSearch();
  await act(async () => trigger.click());
  vi.useFakeTimers();
  await act(async () => typeKeyword(input, "Pending"));
  await act(async () => vi.advanceTimersByTimeAsync(100));
  await act(async () => trigger.click());
  expect(input.closest("[inert]")).not.toBeNull();
  expect(document.activeElement).toBe(trigger);
  await act(async () => trigger.click());
  expect(input.closest("[inert]")).toBeNull();
  expect(container.querySelector("input")).toBe(input);
  expect(input.value).toBe("Pending");
  expect(document.activeElement).toBe(input);
  await act(async () => vi.advanceTimersByTimeAsync(199));
  expect(change).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(change).toHaveBeenCalledExactlyOnceWith("Pending");
});

it("keeps the same draft and debounce alive while collapsed", async () => {
  const { input, trigger, change } = await mountKeywordSearch();
  await act(async () => trigger.click());
  vi.useFakeTimers();
  await act(async () => typeKeyword(input, "Beta"));
  await act(async () => vi.advanceTimersByTimeAsync(200));
  await act(async () => trigger.click());
  expect(input.closest("[inert]")).not.toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(change).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(change).toHaveBeenCalledExactlyOnceWith("Beta");
  await act(async () => trigger.click());
  expect(input.value).toBe("Beta");
  expect(document.activeElement).toBe(input);
});

it("ignores composing Escape, collapses without native clearing and keeps Clear open with input focus", async () => {
  const { input, trigger, change, container } = await mountKeywordSearch();
  await act(async () => trigger.click());
  const composingEscape = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
    isComposing: true,
  });
  await act(async () => input.dispatchEvent(composingEscape));
  expect(composingEscape.defaultPrevented).toBe(false);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => input.dispatchEvent(escape));
  expect(escape.defaultPrevented).toBe(true);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(trigger);
  expect(input.value).toBe("Alpha");
  expect(change).not.toHaveBeenCalled();
  await act(async () => trigger.click());
  const clear = container.querySelector('button[aria-label="Clear search"]');
  if (!(clear instanceof HTMLButtonElement)) {
    throw new Error("Expected the disclosed search's Clear action");
  }
  vi.useFakeTimers();
  await act(async () => clear.click());
  expect(input.value).toBe("");
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(input);
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(change).toHaveBeenCalledExactlyOnceWith("");
});
