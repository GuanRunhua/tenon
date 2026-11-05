import { readFileSync } from "node:fs";

import { Field } from "@base-ui/react/field";
import { RiHome5Line, RiSettings3Line, RiShieldUserLine, RiTeamLine } from "@remixicon/react";
import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

// @vitest-environment jsdom
import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/tenon-table.tsx";
import { Input } from "#/components/ui/input.tsx";
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import {
  applyAccountAppearance,
  getAppearanceSnapshot,
} from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

import { AppLayout } from "./app-layout.tsx";
import { getPageScrollElement, useAppFrame } from "./hooks/use-app-frame.ts";

const TABLE_DEFINITION = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true } },
  defaultSort: "name",
});
const TABLE_PAGE = TABLE_DEFINITION.offsetOutput.parse({
  items: [{ id: "one", name: "Frame row" }],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
});
const TABLE_HELPER = createColumnHelper<
  typeof TENON_TABLE_FEATURES,
  (typeof TABLE_PAGE.items)[number]
>();
const TABLE_COLUMNS = TABLE_HELPER.columns([TABLE_HELPER.accessor("name", { header: "Name" })]);
const TABLE_BINDING = defineTableConfig(TABLE_DEFINITION, {
  queryOptions: () => ({
    queryKey: ["frame-table"],
    queryFn: async () => TABLE_PAGE,
    initialData: TABLE_PAGE,
  }),
});
function TableFixture() {
  const table = useTableSearch(TABLE_BINDING, { syncToUrl: false });
  return (
    <TenonTable
      table={table}
      columns={TABLE_COLUMNS}
      label="Frame rows"
      toolbar={{ tools: { fullscreen: true } }}
    />
  );
}

let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
let width = 1440;
let menuWidth = 700;
let headerHeight = 76;
let footerHeight = 112;
let anchorTop = 120;
let tabBodyHeight = 40;
let tabStripHeight = 42;
const nativeAnimate = vi.hoisted(() =>
  vi.fn<(element: Element, keyframes: { transform: string[] }) => { cancel: () => void }>(() => ({
    cancel: () => {},
  })),
);
vi.mock("motion/mini", () => ({ animate: nativeAnimate }));

let reducedMotion = true;
const mediaListeners = new Set<() => void>();
const resizeListeners = new Set<() => void>();
const restoreBrowserMethods: (() => void)[] = [];

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  applyAccountAppearance(null);
  localStorage.clear();
  sessionStorage.clear();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-vt");
  mediaListeners.clear();
  resizeListeners.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const restore of restoreBrowserMethods.splice(0)) {
    restore();
  }
});

// `page` renders each route through PageContainer instead of the plain fixture page.
async function mountFrame(
  layout: Partial<LayoutPreferences> = {},
  hasTable = false,
  extraMenus = 0,
  page?: { fill: boolean },
) {
  width = 1440;
  menuWidth = 700;
  headerHeight = 76;
  footerHeight = 112;
  anchorTop = 120;
  tabBodyHeight = 40;
  tabStripHeight = 42;
  reducedMotion = true;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      if (query.includes("reduced-motion")) {
        return reducedMotion;
      }
      const min = query.match(/min-width:\s*(\d+)px/);
      const max = query.match(/max-width:\s*(\d+)px/);
      if (min) {
        return width >= Number(min[1]);
      }
      if (max) {
        return width <= Number(max[1]);
      }
      return false;
    },
    addEventListener: (_name: string, callback: () => void) => mediaListeners.add(callback),
    removeEventListener: (_name: string, callback: () => void) => mediaListeners.delete(callback),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      callback: () => void;
      targets = new Set<Element>();
      constructor(callback: ResizeObserverCallback) {
        this.callback = () =>
          callback(
            Array.from(this.targets, (target) => {
              const bounds = target.getBoundingClientRect();
              const size = [{ inlineSize: bounds.width, blockSize: bounds.height }];
              return {
                target,
                contentRect: bounds,
                borderBoxSize: size,
                contentBoxSize: size,
                devicePixelContentBoxSize: size,
              };
            }),
            this,
          );
      }
      observe(target: Element) {
        this.targets.add(target);
        resizeListeners.add(this.callback);
      }
      unobserve(target: Element) {
        this.targets.delete(target);
      }
      disconnect() {
        resizeListeners.delete(this.callback);
      }
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  for (const name of ["scrollTo", "scrollBy", "scrollIntoView"]) {
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      value: function (this: HTMLElement, options: ScrollToOptions = {}) {
        if (name === "scrollTo") {
          this.scrollTop = options.top ?? this.scrollTop;
          this.scrollLeft = options.left ?? this.scrollLeft;
        } else if (name === "scrollBy") {
          this.scrollTop += options.top ?? 0;
          this.scrollLeft += options.left ?? 0;
        }
        this.dispatchEvent(new Event("scroll"));
      },
    });
    restoreBrowserMethods.push(() => {
      if (previous) {
        Object.defineProperty(HTMLElement.prototype, name, previous);
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, name);
      }
    });
  }
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const frame = document.querySelector<HTMLElement>("[data-app-frame]");
    const scroll = frame?.dataset.scrollMode === "layout" ? frame.scrollTop : 0;
    let top = 0;
    let measuredWidth = width;
    let height = 40;
    let left = 0;
    if (this.hasAttribute("data-app-frame")) {
      height = 800;
    } else if (this.hasAttribute("data-app-header")) {
      top = 12 - scroll;
      height = headerHeight;
    } else if (this.hasAttribute("data-app-tabs")) {
      top = headerHeight + 24 - scroll;
      height = tabStripHeight;
    } else if (this.classList.contains("page-tab-body")) {
      height = tabBodyHeight;
    } else if (this.hasAttribute("data-app-footer")) {
      height = footerHeight;
      top = 800 - height - 12;
    } else if (this.tagName === "MAIN") {
      top = headerHeight + 66 - scroll;
      left = 300;
      measuredWidth = width - 312;
      height = 650;
    } else if (this.getAttribute("aria-hidden") === "true" && this.closest('a[href="/roles"]')) {
      top = 240;
    } else if (this.id === "row") {
      const mainScroll =
        frame?.dataset.scrollMode === "content" ? (this.closest("main")?.scrollTop ?? 0) : 0;
      top = headerHeight + 100 - scroll - mainScroll;
    } else if (this.hasAttribute("data-header-menu")) {
      measuredWidth = menuWidth;
    } else if (this.hasAttribute("data-nav-probe")) {
      measuredWidth = 140;
    } else if (this.hasAttribute("data-more-probe")) {
      measuredWidth = 80;
    } else if (this.hasAttribute("data-nav-entry")) {
      top = anchorTop;
      measuredWidth = 140;
    } else if (this.hasAttribute("data-app-subpanel")) {
      measuredWidth = 288;
      height = 600;
    } else if (this.dataset.slot === "sidebar-content") {
      top = 100;
      height = 650;
    } else if (this.dataset.slot === "sidebar-inner") {
      measuredWidth = this.closest('[data-state="collapsed"]') ? 64 : 256;
    }
    return {
      x: left,
      y: top,
      left,
      top,
      right: left + measuredWidth,
      bottom: top + height,
      width: measuredWidth,
      height,
      toJSON: () => ({}),
    };
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.hasAttribute("data-app-frame")) {
      return 800;
    }
    return this.tagName === "MAIN" ? 650 : 40;
  });
  const i18n = createI18n();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  let account: Awaited<ReturnType<typeof orpcClient.account.me>> = {
    id: "019a17e4-3c4b-7000-8000-000000000071",
    name: "Frame",
    email: "frame@example.test",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: ["user.read", "role.read"],
    locale: "en",
    preferences: preferencesSchema.parse({ themeMode: "light", layout }),
  };
  setCachedAccount(queryClient, account);
  applyAccountAppearance(account);
  const mounted = vi.fn<() => void>();
  const submitted = vi.fn<(value: { name: string }) => void>();
  let currentFrame: ReturnType<typeof useAppFrame> | undefined;
  let tabs: ReturnType<typeof usePageTabsStore> | undefined;
  function ExamplePage() {
    const appFrame = useAppFrame();
    const pageTabs = usePageTabsStore();
    useEffect(() => {
      currentFrame = appFrame;
      tabs = pageTabs;
    }, [appFrame, pageTabs]);
    useEffect(() => {
      mounted();
    }, []);
    const form = useForm({
      defaultValues: { name: "Initial" },
      validators: { onSubmit: z.object({ name: z.string().min(3, "Too short") }) },
      onSubmit: ({ value }) => {
        submitted(value);
      },
    });
    if (page) {
      return (
        <PageContainer header={{ title: "Frame page" }} content={{ fill: page.fill }}>
          <section aria-label="Filled card" className="min-h-0 grow basis-0" />
        </PageContainer>
      );
    }
    return (
      <>
        <h1 id="row" tabIndex={-1}>
          Frame page
        </h1>
        <FormPresentation>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.Field name="name">
              {(field) => (
                <FormField label="Name" required invalid={field.state.meta.errors.length > 0}>
                  <Field.Control
                    render={<Input />}
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                  <Field.Error match>
                    {field.state.meta.errors.map((error) => error?.message).join(", ")}
                  </Field.Error>
                </FormField>
              )}
            </form.Field>
            <button type="submit">Submit fixture</button>
          </form>
        </FormPresentation>
        {hasTable && <TableFixture />}
      </>
    );
  }
  const base = createRootRouteWithContext<{
    queryClient: QueryClient;
    i18n: ReturnType<typeof createI18n>;
  }>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: account, ability: defineAbilityFor(account.permissions) }),
    component: () => (
      <PageTabsProvider>
        <AppLayout />
      </PageTabsProvider>
    ),
  });
  const home = createRoute({
    getParentRoute: () => app,
    path: "/",
    component: ExamplePage,
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
  });
  const users = createRoute({
    getParentRoute: () => app,
    path: "users",
    component: ExamplePage,
    staticData: {
      title: "navigation.users",
      nav: { icon: RiTeamLine, group: "system", order: 0, permission: "user.read" },
    },
  });
  const roles = createRoute({
    getParentRoute: () => app,
    path: "roles",
    component: ExamplePage,
    staticData: {
      title: "navigation.systemGroup",
      nav: { icon: RiShieldUserLine, group: "system", order: 1, permission: "role.read" },
    },
  });
  const settings = createRoute({
    getParentRoute: () => app,
    path: "settings",
    staticData: {
      title: "navigation.systemGroup",
      nav: { icon: RiSettings3Line, group: "system", order: 2 },
    },
  });
  const overview = createRoute({
    getParentRoute: () => settings,
    path: "/",
    component: ExamplePage,
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "system", order: 0 } },
  });
  const detail = createRoute({
    getParentRoute: () => settings,
    path: "detail",
    component: ExamplePage,
    staticData: { title: "navigation.users", nav: { icon: RiTeamLine, group: "system", order: 1 } },
  });
  const longMenu = Array.from({ length: extraMenus }, (_, index) =>
    createRoute({
      getParentRoute: () => app,
      path: `extra-${index}`,
      component: ExamplePage,
      staticData: {
        title: "navigation.users",
        nav: { icon: RiTeamLine, group: "home", order: index + 1 },
      },
    }),
  );
  const router = createRouter({
    routeTree: base.addChildren([
      app.addChildren([home, ...longMenu, users, roles, settings.addChildren([overview, detail])]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/users?q=retained"] }),
    context: { queryClient, i18n },
    scrollRestoration: true,
    getScrollRestorationKey: (location) => location.href,
    scrollToTopSelectors: ['[data-scroll-restoration-id="main-content"]'],
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <PreferenceConfigProvider>
            <RouterProvider router={router} />
          </PreferenceConfigProvider>
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  async function setAppearance(patch: Parameters<typeof preferencesSchema.parse>[0]) {
    account = { ...account, preferences: preferencesSchema.parse(patch) };
    await act(async () => {
      setCachedAccount(queryClient, account);
      applyAccountAppearance(account);
    });
  }
  async function setLayout(patch: Partial<LayoutPreferences>) {
    await setAppearance({
      ...account.preferences,
      layout: { ...account.preferences.layout, ...patch },
    });
  }
  return {
    container,
    router,
    mounted,
    submitted,
    setLayout,
    setAppearance,
    setAccount: async (patch: Partial<typeof account>) => {
      account = { ...account, ...patch };
      await act(async () => {
        setCachedAccount(queryClient, account);
        applyAccountAppearance(account);
        await router.invalidate();
      });
    },
    i18n,
    queryClient,
    frame: () => {
      if (!currentFrame) {
        throw new Error("Expected real frame");
      }
      return currentFrame;
    },
    tabs: () => {
      if (!tabs) {
        throw new Error("Expected real tab store");
      }
      return tabs;
    },
  };
}

// jsdom has no document snapshots or WAAPI; only those browser APIs are substituted, never Router.
function installPageTransitionApi(typed = true, hasActiveApi = true) {
  let current: ViewTransition | null = null;
  const runs: { transition: ViewTransition; finish: () => void; skip: () => void }[] = [];
  const animations: {
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null;
    options?: number | KeyframeAnimationOptions;
    cancel: ReturnType<typeof vi.fn>;
  }[] = [];
  const start = vi.fn<(options?: Parameters<Document["startViewTransition"]>[0]) => ViewTransition>(
    (options) => {
      const ready = Promise.withResolvers<void>();
      const finished = Promise.withResolvers<void>();
      const done = Promise.withResolvers<void>();
      let skipped = false;
      const transition = {
        ready: ready.promise,
        finished: finished.promise,
        updateCallbackDone: done.promise,
        types: new Set(typeof options === "object" ? options.types : []),
        skipTransition: vi.fn<() => void>(() => {
          skipped = true;
          ready.reject(new DOMException("Skipped", "AbortError"));
          void done.promise.then(() => finished.resolve());
        }),
      } satisfies ViewTransition;
      current?.skipTransition();
      current = transition;
      runs.push({ transition, finish: () => finished.resolve(), skip: transition.skipTransition });
      void finished.promise.then(() => {
        if (current === transition) {
          current = null;
        }
      });
      const update = typeof options === "function" ? options : options?.update;
      queueMicrotask(() => {
        void Promise.resolve(update?.()).then(() => {
          done.resolve();
          if (!skipped) {
            ready.resolve();
          }
        });
      });
      return transition;
    },
  );
  const replacements: [object, string, PropertyDescriptor][] = [
    [document, "startViewTransition", { value: start }],
    [CSS, "supports", { value: vi.fn<() => boolean>(() => typed) }],
    [
      HTMLElement.prototype,
      "animate",
      {
        value: (
          keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
          options?: number | KeyframeAnimationOptions,
        ) => {
          const cancel = vi.fn<() => void>();
          animations.push({ keyframes, options, cancel });
          return { cancel };
        },
      },
    ],
  ];
  if (hasActiveApi) {
    replacements.push([document, "activeViewTransition", { get: () => current }]);
  }
  for (const [target, name, descriptor] of replacements) {
    const previous = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { configurable: true, ...descriptor });
    restoreBrowserMethods.push(() => {
      if (previous) {
        Object.defineProperty(target, name, previous);
        return;
      }
      Reflect.deleteProperty(target, name);
    });
  }
  return { start, runs, animations };
}

async function setReducedMotion(reduced: boolean) {
  await act(async () => {
    reducedMotion = reduced;
    mediaListeners.forEach((listener) => listener());
  });
}

// Native animation keeps the slide running through the page's own renders; a clock kept on the main
// thread spends those renders and shows the marker most of the way there on its first frame.
it("slides the current marker natively from the item it replaces, unless motion is reduced", async () => {
  const fixture = await mountFrame();
  await setReducedMotion(false);
  nativeAnimate.mockClear();

  await act(async () => fixture.router.navigate({ href: "/roles" }));

  expect(nativeAnimate).toHaveBeenCalledOnce();
  const [element, keyframes] = nativeAnimate.mock.calls[0] ?? [];
  expect(element?.closest("a")?.getAttribute("href")).toBe("/roles");
  expect(keyframes?.transform).toStrictEqual(["translate(0px, -240px) scale(1, 1)", "none"]);

  await setReducedMotion(true);
  nativeAnimate.mockClear();
  await act(async () => fixture.router.navigate({ href: "/users" }));
  expect(nativeAnimate).not.toHaveBeenCalled();
});

it("keeps the visual outlet stable across navigation, preference edits and refresh without mount animation", async () => {
  const fixture = await mountFrame({ pageTransition: "fade" });
  const outlet = fixture.container.querySelector("main > .app-page-outlet");
  expect(outlet).not.toBeNull();
  expect(outlet?.classList.contains("animate-in")).toBe(false);
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
  await fixture.setLayout({ pageTransition: "zoom" });
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
  await act(async () => fixture.router.invalidate());
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
  await act(async () => fixture.tabs().getState().refreshTab("/roles"));
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
  expect(outlet?.classList.contains("animate-in")).toBe(false);
});

it("animates real Router pathname commits once while query, hash and current/background refresh keep their owners", async () => {
  const native = installPageTransitionApi();
  const fixture = await mountFrame({ pageTransition: "fade" });
  expect(native.start).not.toHaveBeenCalled();
  await setReducedMotion(false);
  expect(native.start).not.toHaveBeenCalled();
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  expect(native.start).toHaveBeenCalledTimes(1);
  expect(native.runs[0]?.transition.types.has("tenon-page")).toBe(true);
  expect(native.animations).toHaveLength(2);
  expect(native.animations.map((animation) => animation.options)).toMatchObject([
    { pseudoElement: "::view-transition-old(tenon-page)", duration: 150 },
    { pseudoElement: "::view-transition-new(tenon-page)", duration: 300 },
  ]);
  await act(async () => native.runs[0]?.finish());
  expect(document.documentElement.hasAttribute("data-page-transition")).toBe(false);
  expect(native.animations.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(
    true,
  );
  await act(async () => fixture.router.navigate({ href: "/roles?q=updated#row" }));
  await act(async () => fixture.tabs().getState().refreshTab("/roles"));
  expect(native.start).toHaveBeenCalledTimes(1);
  await act(async () => fixture.tabs().getState().refreshTab("/users"));
  expect(native.start).toHaveBeenCalledTimes(2);
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/users");
  expect(fixture.tabs().getState().refreshEpoch).toBe(2);
  await act(async () => native.runs[1]?.finish());
  await act(async () => {
    fixture.router.history.back();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/roles");
  expect(native.start).toHaveBeenCalledTimes(3);
  await act(async () => native.runs[2]?.finish());
  await act(async () => {
    fixture.router.history.forward();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/users");
  expect(native.start).toHaveBeenCalledTimes(4);
  await act(async () => native.runs[3]?.finish());
});

it.each([
  [false, true],
  [true, false],
])("bypasses the whole native option without typed=%s or active API=%s", async (typed, active) => {
  const native = installPageTransitionApi(typed, active);
  const fixture = await mountFrame({ pageTransition: "fade" });
  await setReducedMotion(false);
  expect(fixture.router.options.defaultViewTransition).toBe(false);
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  expect(native.start).not.toHaveBeenCalled();
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/roles");
});

it.each(["content", "layout"] as const)(
  "keeps old snapshot offsets and lets the live incoming image grow in %s scrolling",
  async (scrollMode) => {
    const native = installPageTransitionApi();
    const fixture = await mountFrame({ pageTransition: "fade", scrollMode });
    await setReducedMotion(false);
    const owner = getPageScrollElement();
    const outlet = fixture.container.querySelector<HTMLElement>("main > .app-page-outlet");
    if (!owner || !outlet) {
      throw new Error("Expected real scroll and visual owners");
    }
    // Shadow this one DOM node; spying on its inherited mock would replace every fixture box.
    outlet.getBoundingClientRect = () =>
      new DOMRect(300, 142 - owner.scrollTop, 1128, owner.scrollTop > 0 ? 1000 : 650);
    await act(async () => {
      owner.scrollTop = 120;
      owner.dispatchEvent(new Event("scroll"));
    });
    await act(async () => fixture.router.navigate({ href: "/roles" }));
    expect(owner.scrollTop).toBe(0);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--page-transition-inset")).toBe("142px 0px 0px 300px");
    expect(style.getPropertyValue("--page-old-inset")).toBe("-120px auto auto 0px");
    expect(style.getPropertyValue("--page-old-width")).toBe("1128px");
    expect(style.getPropertyValue("--page-old-height")).toBe("1000px");
    expect(style.getPropertyValue("--page-new-inset")).toBe("0px auto auto 0px");
    expect(style.getPropertyValue("--page-new-width")).toBe("1128px");
    // Native new snapshots recapture live content; a ready-time height must not squeeze it later.
    expect(style.getPropertyValue("--page-new-height")).toBe("");
    const heading = outlet.querySelector("h1");
    const extraContent = document.createElement("section");
    extraContent.textContent = "Late arriving content";
    outlet.append(extraContent);
    outlet.getBoundingClientRect = () => new DOMRect(300, 142, 1128, 1300);
    expect(outlet.getBoundingClientRect().height).toBe(1300);
    expect(outlet.querySelector("h1")).toBe(heading);
    expect(style.getPropertyValue("--page-new-height")).toBe("");
    expect(style.getPropertyValue("--page-old-height")).toBe("1000px");
    expect(native.start).toHaveBeenCalledTimes(1);
    expect(native.animations).toHaveLength(2);
    await act(async () => native.runs[0]?.finish());
    expect(style.getPropertyValue("--page-transition-inset")).toBe("");
    expect(style.getPropertyValue("--page-old-inset")).toBe("");
    await act(async () => {
      fixture.router.history.back();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(getPageScrollElement()).toBe(owner);
    expect(owner.scrollTop).toBe(120);
    expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
    await act(async () => native.runs[1]?.finish());
  },
);

it("honors off and live reduction, cancels owned snapshots, and leaves theme transitions independent", async () => {
  const native = installPageTransitionApi();
  const fixture = await mountFrame({ pageTransition: "none" });
  await setReducedMotion(false);
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  expect(native.start).not.toHaveBeenCalled();
  await fixture.setLayout({ pageTransition: "zoom" });
  expect(native.start).not.toHaveBeenCalled();
  document.documentElement.dataset.vt = "expand";
  await act(async () => fixture.router.navigate({ href: "/users" }));
  expect(native.start).not.toHaveBeenCalled();
  expect(document.documentElement.dataset.vt).toBe("expand");
  delete document.documentElement.dataset.vt;
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  expect(native.start).toHaveBeenCalledTimes(1);
  expect(native.animations).toHaveLength(2);
  await setReducedMotion(true);
  expect(native.runs[0]?.skip).toHaveBeenCalledTimes(1);
  expect(native.animations.every((animation) => animation.cancel.mock.calls.length > 0)).toBe(true);
  expect(document.documentElement.hasAttribute("data-page-transition")).toBe(false);
  await act(async () => fixture.router.navigate({ href: "/users" }));
  expect(native.start).toHaveBeenCalledTimes(1);
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/users");
});

it("does not create snapshots or alter history when the real native navigation blocker cancels", async () => {
  const native = installPageTransitionApi();
  const fixture = await mountFrame({ pageTransition: "fade" });
  await setReducedMotion(false);
  const before = fixture.router.history.location.href;
  const blocker = vi.fn<() => boolean>(() => true);
  const unblock = fixture.router.history.block({
    blockerFn: blocker,
    enableBeforeUnload: false,
  });
  await act(async () => {
    // A canceled native history operation has no Router commit promise to await.
    void fixture.router.navigate({ href: "/roles" });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(blocker).toHaveBeenCalledTimes(1);
  expect(native.start).not.toHaveBeenCalled();
  expect(fixture.router.history.location.href).toBe(before);
  expect(fixture.router.state.resolvedLocation?.href).toBe(before);
  unblock();
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  expect(native.start).toHaveBeenCalledTimes(1);
  await act(async () => native.runs[0]?.finish());
});

it("keeps one random choice for each snapshot pair and prevents retired completion clearing its replacement", async () => {
  const native = installPageTransitionApi();
  const fixture = await mountFrame({ pageTransition: "random" });
  await setReducedMotion(false);
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = getAppearanceSnapshot().preferences;
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  expect(document.documentElement.dataset.pageTransition).toBe("slide");
  expect(native.animations.slice(0, 2).map((animation) => animation.keyframes)).toMatchObject([
    { transform: ["none", "translateX(-60px)"] },
    { transform: ["translateX(60px)", "none"] },
  ]);
  await act(async () => fixture.router.navigate({ href: "/users" }));
  expect(document.documentElement.dataset.pageTransition).toBe("fade");
  await act(async () => native.runs[0]?.finish());
  expect(document.documentElement.dataset.pageTransition).toBe("fade");
  expect(native.animations.slice(2).map((animation) => animation.keyframes)).toMatchObject([
    { opacity: [1, 0] },
    { opacity: [0, 1] },
  ]);
  expect(
    native.animations.slice(2).every((animation) => animation.cancel.mock.calls.length === 0),
  ).toBe(true);
  expect(getAppearanceSnapshot().preferences).toBe(before);
  await act(async () => native.runs[1]?.finish());
  expect(document.documentElement.hasAttribute("data-page-transition")).toBe(false);
});

async function resizeTo(next: number) {
  await act(async () => {
    width = next;
    for (const callback of mediaListeners) {
      callback();
    }
    window.dispatchEvent(new Event("resize"));
    for (const callback of resizeListeners) {
      callback();
    }
  });
}

it("keeps a dirty validated form, focus, real tabs and full URL through every mode and profile", async () => {
  const fixture = await mountFrame();
  const input = fixture.container.querySelector<HTMLInputElement>("[data-form-field] input");
  const form = input?.closest("form");
  if (!input || !form) {
    throw new Error("Expected real form");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "x");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    input.focus();
  });
  expect(form.textContent).toContain("Too short");
  const store = fixture.tabs();
  const beforeTabs = store.getState().tabs;
  const modes: LayoutPreferences["navigationMode"][] = [
    "horizontal",
    "top-hybrid-header-first",
    "top-hybrid-sidebar-first",
    "vertical-mix",
    "vertical-hybrid-header-first",
    "vertical",
  ];
  for (const navigationMode of modes) {
    await fixture.setLayout({ navigationMode });
    expect(fixture.container.querySelector("[data-form-field] input")).toBe(input);
    expect(input.value).toBe("x");
    expect(document.activeElement).toBe(input);
    expect(form.textContent).toContain("Too short");
    expect(fixture.tabs()).toBe(store);
    expect(store.getState().tabs).toBe(beforeTabs);
    expect(fixture.router.state.location.href).toBe("/users?q=retained");
    expect(fixture.mounted).toHaveBeenCalledOnce();
  }
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    themeMode: "light",
    themePreset: "enterprise-grid",
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 20 },
    },
  });
  expect(fixture.container.querySelector("[data-form-field] input")).toBe(input);
  expect(input.value).toBe("x");
  expect(document.activeElement).toBe(input);
  expect(form.textContent).toContain("Too short");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      input,
      "Complete",
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(fixture.submitted).toHaveBeenCalledWith({ name: "Complete" });
});

it("shares wide collapse while compact/mobile transitions never write browser or account intent", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix", isSubpanelPinned: true });
  const write = vi.spyOn(Storage.prototype, "setItem");
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>("[data-nav-toggle]")?.click(),
  );
  expect(localStorage.getItem("tenon.sidebar")).toBe("collapsed");
  const initialWrites = write.mock.calls.filter(([key]) => key === "tenon.sidebar").length;
  await resizeTo(1023);
  expect(fixture.frame().open).toBe(false);
  expect(fixture.frame().isPanelPinned).toBe(false);
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>("[data-nav-toggle]")?.click(),
  );
  expect(fixture.frame().open).toBe(true);
  await resizeTo(767);
  expect(fixture.frame().isMobile).toBe(true);
  expect(fixture.container.querySelectorAll('[data-slot="sidebar-gap"]')).toHaveLength(0);
  await resizeTo(768);
  expect(fixture.frame().open).toBe(false);
  await resizeTo(1024);
  expect(fixture.frame().open).toBe(false);
  expect(fixture.frame().isPanelPinned).toBe(true);
  expect(write.mock.calls.filter(([key]) => key === "tenon.sidebar")).toHaveLength(initialWrites);
  await fixture.setLayout({ navigationMode: "horizontal" });
  expect(fixture.container.querySelector("[data-nav-toggle]")).toBeNull();
  const shortcut = new KeyboardEvent("keydown", {
    key: "b",
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => window.dispatchEvent(shortcut));
  expect(shortcut.defaultPrevented).toBe(false);
  expect(localStorage.getItem("tenon.sidebar")).toBe("collapsed");
  await act(async () => fixture.frame().resetWideCollapse());
  expect(localStorage.getItem("tenon.sidebar")).toBe("expanded");
});

it("publishes measured geometry, bridges current offset and keeps a single restoration identity", async () => {
  const fixture = await mountFrame({ isFooterVisible: true, isFooterFixed: true });
  const main = fixture.container.querySelector<HTMLElement>("main");
  const frame = fixture.container.querySelector<HTMLElement>("[data-app-frame]");
  if (!main || !frame) {
    throw new Error("Expected scroll elements");
  }
  expect(fixture.frame().geometry.headerHeight).toBe(76);
  expect(fixture.frame().geometry.footerHeight).toBe(112);
  expect(frame.style.getPropertyValue("--app-footer-reserve")).toBe("124px");
  main.scrollTop = 180;
  main.dispatchEvent(new Event("scroll"));
  const row = fixture.container.querySelector<HTMLElement>("#row");
  const rowTop = row?.getBoundingClientRect().top;
  await fixture.setLayout({ scrollMode: "layout", isHeaderAndTabsFixed: false });
  expect(getPageScrollElement()).toBe(frame);
  expect(main.scrollTop).toBe(0);
  expect(frame.scrollTop).toBe(180);
  expect(row?.getBoundingClientRect().top).toBe(rowTop);
  expect(
    fixture.container.querySelectorAll('[data-scroll-restoration-id="main-content"]'),
  ).toHaveLength(1);
  await fixture.setLayout({ scrollMode: "content" });
  expect(getPageScrollElement()).toBe(main);
  expect(frame.scrollTop).toBe(0);
  expect(main.scrollTop).toBe(180);
  await act(async () => {
    footerHeight = 156;
    headerHeight = 88;
    for (const callback of resizeListeners) {
      callback();
    }
  });
  expect(fixture.frame().geometry.headerHeight).toBe(88);
  expect(frame.style.getPropertyValue("--app-footer-reserve")).toBe("168px");
  expect(fixture.container.querySelector("footer")?.textContent).toBe("Tenon Built with love");
});

it("moves breadcrumbs once and preserves the actual current cue while browsing another branch", async () => {
  const fixture = await mountFrame(
    { navigationMode: "top-hybrid-header-first", hasBreadcrumbIcons: true },
    false,
    0,
    { fill: false },
  );
  expect(fixture.container.querySelector("header [data-slot=breadcrumb]")).toBeNull();
  const crumbs = fixture.container.querySelectorAll("main [data-slot=breadcrumb]");
  expect(crumbs).toHaveLength(1);
  // The page header places it above the title, outside the outlet's own markup.
  const heading = fixture.container.querySelector("main h1");
  expect(heading && crumbs[0]?.compareDocumentPosition(heading)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(crumbs[0]?.closest("[data-page-transition] > div")?.contains(heading ?? null)).toBe(true);
  const home = fixture.frame().projection.primaryEntries.find((entry) => entry.to === "/");
  const trigger = fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]');
  if (!home || !trigger) {
    throw new Error("Expected primary entries");
  }
  await act(async () => fixture.frame().browseEntry(home, trigger));
  expect(fixture.frame().projection.hasSide).toBe(false);
  expect(fixture.frame().projection.currentPrimaryId).toBe("section:system");
  expect(fixture.router.state.location.href).toBe("/users?q=retained");
  await fixture.setLayout({ navigationMode: "vertical" });
  expect(fixture.container.querySelector("header [data-slot=breadcrumb]")).not.toBeNull();
  expect(fixture.container.querySelector("main [data-slot=breadcrumb]")).toBeNull();
  await resizeTo(767);
  expect(fixture.container.querySelector("[data-slot=breadcrumb]")).toBeNull();
  // The page header keeps the content breadcrumb off phones and out when it is turned off.
  await fixture.setLayout({ navigationMode: "top-hybrid-header-first" });
  expect(fixture.container.querySelector("[data-slot=breadcrumb]")).toBeNull();
  await resizeTo(1440);
  expect(fixture.container.querySelectorAll("main [data-slot=breadcrumb]")).toHaveLength(1);
  await fixture.setLayout({ breadcrumb: false });
  expect(fixture.container.querySelector("[data-slot=breadcrumb]")).toBeNull();
});

it("keeps original-prefix More and moves keyboard focus with responsive repartitioning", async () => {
  const fixture = await mountFrame({ navigationMode: "horizontal" });
  const system = fixture.container.querySelector<HTMLButtonElement>(
    '[data-nav-entry="section:system"]',
  );
  if (!system) {
    throw new Error("Expected System trigger");
  }
  await act(async () => system.focus());
  await act(async () => {
    menuWidth = 170;
    for (const callback of resizeListeners) {
      callback();
    }
  });
  const nav = fixture.container.querySelector<HTMLElement>("[data-header-menu]");
  const more = nav?.querySelector<HTMLButtonElement>("[data-slot=dropdown-menu-trigger]");
  expect(nav?.querySelectorAll("[data-nav-entry]")).toHaveLength(0);
  expect(more?.textContent).toContain("More");
  expect(more?.hasAttribute("data-current-trail")).toBe(true);
  expect(document.activeElement).toBe(more);
});

it("anchors a floating subtree to the retained More trigger after its browse item closes", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-hybrid-header-first" });
  await act(async () => fixture.router.navigate({ href: "/settings/detail" }));
  await act(async () => {
    menuWidth = 170;
    for (const callback of resizeListeners) {
      callback();
    }
  });
  const more = fixture.container.querySelector<HTMLButtonElement>(
    '[data-header-menu] [data-slot="dropdown-menu-trigger"]',
  );
  if (!more) {
    throw new Error("Expected actual More trigger");
  }
  await act(async () => more.click());
  const group = document.querySelector<HTMLElement>(
    '[role="menu"] [data-nav-entry="section:system"]',
  );
  if (!group) {
    throw new Error("Expected More browse item");
  }
  await act(async () => group.click());
  expect(fixture.frame().isPanelFloating).toBe(true);
  expect(fixture.frame().panelAnchor).toBe(more);
  expect(more.isConnected).toBe(true);
  expect(document.querySelector('[data-app-subpanel][data-pinned="false"]')).not.toBeNull();
  expect(fixture.router.state.location.href).toBe("/settings/detail");
});

it.each(["content", "layout"] as const)(
  "restores the same full href through real Router history in %s scrolling",
  async (scrollMode) => {
    const fixture = await mountFrame({ scrollMode });
    const otherHref = `/roles?other=${scrollMode}`;
    const owner = getPageScrollElement();
    if (!owner) {
      throw new Error("Expected actual page scroll owner");
    }
    await act(async () => {
      owner.scrollTop = 200;
      owner.dispatchEvent(new Event("scroll"));
    });
    await act(async () => fixture.router.navigate({ href: otherHref }));
    expect(getPageScrollElement()).toBe(owner);
    expect(owner.scrollTop).toBe(0);
    await act(async () => {
      owner.scrollTop = 48;
      owner.dispatchEvent(new Event("scroll"));
      fixture.router.history.back();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(fixture.router.state.resolvedLocation?.href).toBe("/users?q=retained");
    expect(owner.scrollTop).toBe(200);
    await act(async () => {
      fixture.router.history.forward();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(fixture.router.state.resolvedLocation?.href).toBe(otherHref);
    expect(owner.scrollTop).toBe(48);
  },
);

it("keeps the existing full-href cache valid after both owners have been tracked across modes", async () => {
  const fixture = await mountFrame();
  const main = getPageScrollElement();
  if (!main) {
    throw new Error("Expected main scroll owner");
  }
  const otherHref = "/roles?cross-mode-cache=true";
  await act(async () => {
    main.scrollTop = 200;
    main.dispatchEvent(new Event("scroll"));
    await fixture.router.navigate({ href: otherHref });
  });
  await act(async () => {
    main.scrollTop = 48;
    main.dispatchEvent(new Event("scroll"));
  });
  await fixture.setLayout({ scrollMode: "layout" });
  await act(async () => {
    fixture.router.history.back();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  const frame = getPageScrollElement();
  expect(frame).not.toBe(main);
  expect(frame?.scrollTop).toBe(200);
  // Browsers emit scroll after Router writes scrollTop; jsdom does not emit that native event.
  await act(async () => frame?.dispatchEvent(new Event("scroll")));
  await fixture.setLayout({ scrollMode: "content" });
  await act(async () => fixture.router.navigate({ href: otherHref }));
  expect(main.scrollTop).toBe(48);
  await act(async () => main.dispatchEvent(new Event("scroll")));
  await fixture.setLayout({ scrollMode: "layout" });
  await act(async () => {
    fixture.router.history.back();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(getPageScrollElement()).toBe(frame);
  expect(frame?.scrollTop).toBe(200);
  await act(async () => {
    fixture.router.history.forward();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(fixture.router.state.resolvedLocation?.href).toBe(otherHref);
  expect(frame?.scrollTop).toBe(48);
});

it("gates the existing auxiliary close while retaining Home and the mounted session", async () => {
  const fixture = await mountFrame({ isMiddleClickCloseEnabled: false });
  const store = fixture.tabs();
  const users = fixture.container.querySelector<HTMLElement>('[data-page-tab="/users"]');
  if (!users) {
    throw new Error("Expected current page tab");
  }
  await act(async () =>
    users.dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true })),
  );
  expect(store.getState().tabs.map((tab) => tab.path)).toEqual(["/", "/users"]);
  await fixture.setLayout({ isMiddleClickCloseEnabled: true });
  await act(async () => {
    store.getState().openTab({ path: "/roles", href: "/roles?q=last" });
  });
  const home = fixture.container.querySelector<HTMLElement>('[data-page-tab="/"]');
  const roles = fixture.container.querySelector<HTMLElement>('[data-page-tab="/roles"]');
  if (!home || !roles) {
    throw new Error("Expected Home and background tab");
  }
  await act(async () => {
    home.dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true }));
    roles.dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true }));
  });
  expect(fixture.tabs()).toBe(store);
  expect(store.getState().tabs.map((tab) => tab.path)).toEqual(["/", "/users"]);
  expect(fixture.router.state.location.href).toBe("/users?q=retained");
});

it("binds desktop sidebar text inside its local appearance region", async () => {
  const fixture = await mountFrame();
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    layout: { ...getAppearanceSnapshot().preferences.layout, isDarkSidebarEnabled: true },
  });
  const sidebar = fixture.container.querySelector<HTMLElement>('[data-slot="sidebar-container"]');
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  expect(sidebar?.dataset.appearanceRegion).toBe("dark");
  // A parent outside the region resolves its text colour against the overall light mode.
  expect(sidebar?.classList.contains("text-sidebar-foreground")).toBe(true);
  expect(sidebar?.querySelector('[aria-current="page"]')?.textContent).toBe("Users");
});

it("owns floating and drawer portals, dismisses on Escape and anchor exit, and preserves saved pin", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix", subpanelWidth: 288 });
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    layout: { ...getAppearanceSnapshot().preferences.layout, isDarkSidebarEnabled: true },
  });
  const trigger = fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]');
  if (!trigger) {
    throw new Error("Expected primary rail trigger");
  }
  await act(async () => trigger.click());
  const popup = document.querySelector<HTMLElement>('[data-app-subpanel][data-pinned="false"]');
  expect(popup?.dataset.appearanceRegion).toBe("dark");
  expect(popup?.classList.contains("dark")).toBe(true);
  expect(popup?.style.colorScheme).toBe("dark");
  expect(popup?.style.getPropertyValue("--subpanel-stored-width")).toBe("288px");
  await act(async () =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(fixture.frame().isPanelFloating).toBe(false);
  expect(document.activeElement).toBe(trigger);
  await act(async () => trigger.click());
  await act(async () => {
    anchorTop = 900;
    document.dispatchEvent(new Event("scroll"));
  });
  expect(fixture.frame().isPanelFloating).toBe(false);
  expect(document.activeElement).toBe(fixture.container.querySelector("[data-nav-toggle]"));
  await fixture.setLayout({ isSubpanelPinned: true });
  expect(fixture.frame().isPanelPinned).toBe(true);
  expect(document.querySelector('[data-app-subpanel][data-pinned="true"]')).not.toBeNull();
  await resizeTo(767);
  expect(document.querySelector("[data-app-subpanel]")).toBeNull();
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>("[data-nav-toggle]")?.click(),
  );
  const drawer = document.querySelector<HTMLElement>('[data-mobile="true"]');
  expect(drawer?.dataset.appearanceRegion).toBe("dark");
  expect(drawer?.style.colorScheme).toBe("dark");
  expect(document.querySelectorAll('[data-mobile="true"]')).toHaveLength(1);
  expect(drawer?.textContent).toContain("Users");
  expect(fixture.frame().layout.isSubpanelPinned).toBe(true);
  await resizeTo(1024);
  expect(fixture.frame().isPanelPinned).toBe(true);
});

it("retires floating visibility across breakpoint bands without changing saved navigation intent", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  await act(async () =>
    fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]')?.click(),
  );
  expect(fixture.frame().isPanelFloating).toBe(true);
  await resizeTo(767);
  expect(fixture.frame().isPanelFloating).toBe(false);
  await resizeTo(1024);
  expect(fixture.frame().isPanelFloating).toBe(false);
  await resizeTo(900);
  await act(async () =>
    fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]')?.click(),
  );
  expect(fixture.frame().isPanelFloating).toBe(true);
  await resizeTo(1024);
  expect(fixture.frame().isPanelFloating).toBe(false);
  expect(fixture.frame().layout.navigationMode).toBe("vertical-mix");
  expect(fixture.frame().layout.isSubpanelPinned).toBe(false);
  expect(localStorage.getItem("tenon.sidebar")).toBeNull();
});

it("publishes actual tab body separately from strip controls while retaining saved size and nodes", async () => {
  const fixture = await mountFrame({ tabHeight: 28 });
  const body = fixture.container.querySelector(".page-tab-body");
  for (const tabStyle of ["browser", "solid", "underline"] as const) {
    await fixture.setLayout({ tabStyle });
    expect(fixture.container.querySelector(".page-tab-body")).toBe(body);
    expect(fixture.frame().layout.tabHeight).toBe(28);
  }
  await act(async () => {
    tabBodyHeight = 46;
    tabStripHeight = 56;
    for (const callback of resizeListeners) {
      callback();
    }
  });
  expect(fixture.frame().geometry.tabHeight).toBe(46);
  expect(fixture.frame().geometry.tabsHeight).toBe(56);
  expect(fixture.frame().layout.tabHeight).toBe(28);
  await fixture.setLayout({ tabs: false });
  expect(fixture.frame().geometry.tabHeight).toBe(0);
  expect(fixture.frame().layout.tabHeight).toBe(28);
  await fixture.setLayout({ tabs: true, tabHeight: null });
  expect(fixture.frame().layout.tabHeight).toBeNull();
  expect(
    fixture
      .tabs()
      .getState()
      .tabs.map((tab) => tab.path),
  ).toEqual(["/", "/users"]);
});

it("stretches the outlet for a filling page and publishes the chrome its height excludes", async () => {
  const fixture = await mountFrame(
    { scrollMode: "layout", isFooterVisible: true, isFooterFixed: true },
    false,
    0,
    { fill: true },
  );
  const frame = fixture.container.querySelector<HTMLElement>("[data-app-frame]");
  const outlet = fixture.container.querySelector<HTMLElement>("main > .app-page-outlet");
  const page = outlet?.firstElementChild;
  if (!frame || !outlet || !page) {
    throw new Error("Expected the filling page inside the outlet");
  }
  // The stylesheet stretches the outlet only around a filling container, its direct child.
  expect(page.hasAttribute("data-page-fill")).toBe(true);
  // The page owns its gutters and bottom gap; the outlet keeps only the entry transition.
  expect(outlet.className).not.toContain("page-gutter");
  expect(page.className).toContain("px-(--page-gutter) pt-(--page-gutter) pb-(--page-bottom-gap)");
  expect(page.querySelector('[aria-label="Filled card"]')?.parentElement?.className).toContain(
    "grow",
  );
  // Layout scrolling fills the viewport below these, read by the stylesheet rather than measured.
  expect(frame.style.getPropertyValue("--app-header-height")).toBe("76px");
  expect(frame.style.getPropertyValue("--app-tabs-height")).toBe("42px");
  expect(frame.style.getPropertyValue("--app-footer-reserve")).toBe("124px");
  await act(async () => {
    headerHeight = 96;
    footerHeight = 132;
    for (const callback of resizeListeners) {
      callback();
    }
  });
  expect(frame.style.getPropertyValue("--app-header-height")).toBe("96px");
  expect(frame.style.getPropertyValue("--app-footer-reserve")).toBe("144px");
  await fixture.setLayout({ scrollMode: "content" });
  expect(outlet.firstElementChild).toBe(page);
});

it("saves pin/unpin through the actual preference mutation and keeps URL, store and width intent", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix", subpanelWidth: 288 });
  const account = getCachedAccount(fixture.queryClient);
  if (!account) {
    throw new Error("Expected ambient account");
  }
  const saved = {
    ...account,
    preferences: {
      ...account.preferences,
      layout: { ...account.preferences.layout, isSubpanelPinned: true },
    },
  };
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ json: saved }));
  const store = fixture.tabs();
  await act(async () =>
    fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]')?.click(),
  );
  const pin = document.querySelector<HTMLButtonElement>('button[aria-label="Pin submenu"]');
  if (!pin) {
    throw new Error("Expected actual pin control");
  }
  await act(async () => {
    pin.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(fetch).toHaveBeenCalledOnce();
  const request = fetch.mock.calls[0]?.[0];
  if (!request) {
    throw new Error("Expected actual RPC call");
  }
  const encodedRequest =
    request instanceof Request
      ? request.clone()
      : new Request(new URL(String(request), window.location.href), fetch.mock.calls[0]?.[1]);
  expect(await encodedRequest.json()).toEqual({ json: { layout: { isSubpanelPinned: true } } });
  expect(getCachedAccount(fixture.queryClient)?.preferences.layout.isSubpanelPinned).toBe(true);
  expect(fixture.frame().isPanelPinned).toBe(true);
  expect(fixture.tabs()).toBe(store);
  expect(document.activeElement).toBe(
    fixture.container.querySelector('[data-nav-entry="section:system"]'),
  );
  expect(fixture.router.state.location.href).toBe("/users?q=retained");
  const unpinned = {
    ...saved,
    preferences: {
      ...saved.preferences,
      layout: { ...saved.preferences.layout, isSubpanelPinned: false },
    },
  };
  fetch.mockResolvedValueOnce(Response.json({ json: unpinned }));
  await act(async () => {
    document.querySelector<HTMLButtonElement>('button[aria-label="Unpin submenu"]')?.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fixture.frame().isPanelPinned).toBe(false);
  expect(fixture.frame().isPanelFloating).toBe(true);
  expect(fixture.frame().layout.subpanelWidth).toBe(288);
});

it("hands the same actual fullscreen composite between both page owners and restores captured offset", async () => {
  const fixture = await mountFrame({}, true);
  const main = fixture.container.querySelector<HTMLElement>("main");
  const frame = fixture.container.querySelector<HTMLElement>("[data-app-frame]");
  const toggle = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label="Full screen"]',
  );
  if (!main || !frame || !toggle) {
    throw new Error("Expected actual frame, Table and owners");
  }
  const cell = fixture.container.querySelector("tbody td");
  const store = fixture.tabs();
  await act(async () => {
    main.scrollTop = 160;
    main.dispatchEvent(new Event("scroll"));
    toggle.click();
  });
  expect(main.style.overflow).toBe("hidden");
  await act(async () => {
    main.scrollTop = 0;
    main.dispatchEvent(new Event("scroll"));
  });
  await fixture.setLayout({ scrollMode: "layout" });
  expect(main.style.overflow).toBe("");
  expect(frame.style.overflow).toBe("hidden");
  expect(fixture.container.querySelector('button[aria-label="Exit full screen"]')).toBe(toggle);
  await act(async () => {
    frame.scrollTop = 0;
    frame.dispatchEvent(new Event("scroll"));
    toggle.click();
  });
  expect(frame.style.overflow).toBe("");
  expect(frame.scrollTop).toBe(160);
  expect(fixture.container.querySelector("tbody td")).toBe(cell);
  expect(fixture.tabs()).toBe(store);
  expect(fixture.router.state.location.href).toBe("/users?q=retained");
  await act(async () => {
    frame.scrollTop = 230;
    frame.dispatchEvent(new Event("scroll"));
    toggle.click();
  });
  await act(async () => {
    frame.scrollTop = 0;
    frame.dispatchEvent(new Event("scroll"));
  });
  await fixture.setLayout({ scrollMode: "content" });
  expect(frame.style.overflow).toBe("");
  expect(main.style.overflow).toBe("hidden");
  await act(async () => toggle.click());
  expect(main.style.overflow).toBe("");
  expect(main.scrollTop).toBe(230);
});

function seedNativePreventScrollFocus() {
  const focus: unknown = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "focus")?.value;
  if (typeof focus !== "function") {
    throw new Error("Expected native DOM focus");
  }
  vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (
    this: HTMLElement,
    options,
  ) {
    void options?.preventScroll;
    Reflect.apply(focus, this, [options]);
  });
}

async function pressOutside(input: HTMLElement) {
  await act(async () => {
    input.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 0,
        buttons: 1,
        detail: 1,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        width: 1,
        height: 1,
      }),
    );
    input.focus();
    input.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        button: 0,
        detail: 1,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        width: 1,
        height: 1,
      }),
    );
    input.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0, detail: 1 }));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

it.each(["vertical", "vertical-mix", "top-hybrid-sidebar-first"] as const)(
  "keeps the long collapsed %s menu vertically scrollable in a low viewport",
  async (navigationMode) => {
    const fixture = await mountFrame({ navigationMode }, false, 24);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(320);
    await resizeTo(900);
    const menu = fixture.container.querySelector<HTMLElement>('[data-slot="sidebar-content"]');
    expect(
      fixture.container.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state"),
    ).toBe("collapsed");
    expect(menu?.querySelectorAll("a[href]").length).toBeGreaterThan(24);
    expect(menu?.classList.contains("overflow-y-auto")).toBe(true);
    expect(menu?.classList.contains("overflow-x-hidden")).toBe(true);
    expect(menu?.className).not.toContain("group-data-[collapsible=icon]:overflow-hidden");
    const owner = getPageScrollElement();
    const pageOffset = owner?.scrollTop;
    await act(async () => {
      if (menu) {
        menu.scrollTop = 600;
        menu.dispatchEvent(new Event("scroll"));
      }
    });
    expect(owner?.scrollTop).toBe(pageOffset);
    expect(menu?.querySelector('a[href="/extra-23"]')).not.toBeNull();
  },
);

it.each(["top-hybrid-header-first", "vertical-mix", "vertical-hybrid-header-first"] as const)(
  "retires %s temporary browse and floating intent through real Back",
  async (navigationMode) => {
    const fixture = await mountFrame({ navigationMode });
    await act(async () => fixture.router.navigate({ href: "/" }));
    await act(async () => fixture.frame().changeOpen(false));
    await act(async () =>
      fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]')?.click(),
    );
    if (navigationMode === "vertical-hybrid-header-first") {
      const entry = fixture.frame().projection.railEntries.find((item) => item.children.length > 0);
      await act(async () =>
        Array.from(
          fixture.container.querySelectorAll<HTMLElement>(".app-navigation-rail [data-nav-entry]"),
        )
          .find((element) => element.dataset.navEntry === entry?.id)
          ?.click(),
      );
    }
    expect(fixture.frame().projection.selectedPrimaryId).toBe("section:system");
    await act(async () => fixture.router.navigate({ href: "/users?review-back=true" }));
    await act(async () => {
      fixture.router.history.back();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(fixture.router.state.resolvedLocation?.href).toBe("/");
    expect(fixture.frame().projection.selectedPrimaryId).toBe(
      fixture.frame().projection.currentPrimaryId,
    );
    expect(fixture.frame().isPanelFloating).toBe(false);
    expect(fixture.frame().projection.hasSide).toBe(navigationMode === "vertical-mix");
    expect(localStorage.getItem("tenon.sidebar")).toBe("collapsed");
    expect(fixture.frame().layout.navigationMode).toBe(navigationMode);
    expect(fixture.frame().layout.isSubpanelPinned).toBe(false);
  },
);

it("retires actual same-href navigation and mode round trips while profile edits keep mounted business state", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  const trigger = fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]');
  await act(async () => trigger?.click());
  const store = fixture.tabs();
  const input = fixture.container.querySelector<HTMLInputElement>("[data-form-field] input");
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    themePreset: "enterprise-grid",
  });
  expect(fixture.frame().isPanelFloating).toBe(true);
  expect(fixture.container.querySelector("[data-form-field] input")).toBe(input);
  const before = fixture.router.state.resolvedLocation?.state.__TSR_key;
  await act(async () => {
    fixture.router.history.push("/users?q=retained");
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(fixture.router.state.resolvedLocation?.state.__TSR_key).not.toBe(before);
  expect(fixture.frame().isPanelFloating).toBe(false);
  expect(fixture.tabs()).toBe(store);
  await act(async () => trigger?.click());
  expect(fixture.frame().isPanelFloating).toBe(true);
  await fixture.setLayout({ navigationMode: "top-hybrid-sidebar-first" });
  await fixture.setLayout({ navigationMode: "vertical-mix" });
  expect(fixture.frame().isPanelFloating).toBe(false);
  await fixture.setLayout({ navigationMode: "top-hybrid-header-first" });
  await act(async () => fixture.router.navigate({ href: "/" }));
  await act(async () =>
    fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]')?.click(),
  );
  expect(fixture.frame().projection.hasSide).toBe(true);
  await fixture.setLayout({ navigationMode: "horizontal" });
  await fixture.setLayout({ navigationMode: "top-hybrid-header-first" });
  expect(fixture.frame().projection.hasSide).toBe(false);
});

it("gives the actual floating dialog its localized visible group name", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  await act(async () =>
    fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]')?.click(),
  );
  const popup = document.querySelector<HTMLElement>('[data-app-subpanel][role="dialog"]');
  const label =
    popup?.getAttribute("aria-label") ??
    popup
      ?.getAttribute("aria-labelledby")
      ?.split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
  expect(label).toBe("System");
  expect(popup?.textContent).toContain("System");
});

it.each(["vertical-mix", "vertical-hybrid-header-first"] as const)(
  "announces actual closed/open/Escape/outside/pinned %s panel state",
  async (navigationMode) => {
    const fixture = await mountFrame({ navigationMode });
    if (navigationMode === "vertical-hybrid-header-first") {
      await act(async () => fixture.router.navigate({ href: "/settings/detail" }));
    }
    const entry = fixture.frame().projection.railEntries.find((item) => item.children.length > 0);
    const trigger = Array.from(
      fixture.container.querySelectorAll<HTMLElement>(".app-navigation-rail [data-nav-entry]"),
    ).find((element) => element.dataset.navEntry === entry?.id);
    if (!trigger) {
      throw new Error("Expected actual panel rail trigger");
    }
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await act(async () => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    await act(async () =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      ),
    );
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await act(async () => trigger.click());
    const input = fixture.container.querySelector<HTMLElement>("[data-form-field] input");
    if (!input) {
      throw new Error("Expected actual outside input");
    }
    await pressOutside(input);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await fixture.setLayout({ isSubpanelPinned: true });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.hasAttribute("data-browsed")).toBe(true);
  },
);

it("reports the actual Header subtree on the sidebar-first rail", async () => {
  const fixture = await mountFrame({ navigationMode: "top-hybrid-sidebar-first" });
  const system = fixture.container.querySelector<HTMLElement>(
    '.app-navigation-rail [data-nav-entry="section:system"]',
  );
  expect(system?.getAttribute("aria-expanded")).toBe("true");
  await act(async () => fixture.router.navigate({ href: "/" }));
  expect(system?.getAttribute("aria-expanded")).toBe("false");
  expect(fixture.frame().projection.headerEntries).toHaveLength(0);
});

it("keeps an outside input and a new route h1 focused when floating navigation closes", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  seedNativePreventScrollFocus();
  const trigger = fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]');
  await act(async () => {
    trigger?.focus();
    trigger?.click();
  });
  const input = fixture.container.querySelector<HTMLElement>("[data-form-field] input");
  if (!input) {
    throw new Error("Expected actual outside input");
  }
  await pressOutside(input);
  expect(fixture.frame().isPanelFloating).toBe(false);
  expect(document.activeElement).toBe(input);
  await act(async () => {
    trigger?.focus();
    trigger?.click();
  });
  await act(async () => fixture.router.navigate({ href: "/roles?focus-owner=true" }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(document.activeElement).toBe(fixture.container.querySelector("main h1"));
  await act(async () => {
    trigger?.focus();
    trigger?.click();
  });
  await act(async () =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(document.activeElement).toBe(trigger);
});

it("keeps later focus when pinning follows an unrelated floating close", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  seedNativePreventScrollFocus();
  const trigger = fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]');
  await act(async () => {
    trigger?.focus();
    trigger?.click();
  });
  expect(fixture.frame().isPanelFloating).toBe(true);
  await act(async () => {
    trigger?.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(fixture.frame().isPanelFloating).toBe(false);
  const input = fixture.container.querySelector<HTMLElement>("[data-form-field] input");
  if (!input) {
    throw new Error("Expected actual outside input");
  }
  input.focus();
  await fixture.setLayout({ isSubpanelPinned: true });
  expect(fixture.frame().isPanelPinned).toBe(true);
  expect(document.activeElement).toBe(input);
});

async function searchShortcut() {
  await act(async () =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }),
    ),
  );
}
async function searchInput(value: string) {
  const input = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (!input) {
    throw new Error("Expected actual search combobox");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

it("keeps hidden search available with Meta/Ctrl K, includes actual overview and deep pages, and handles primitive keyboard navigation", async () => {
  const fixture = await mountFrame({ navigationMode: "horizontal" });
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    layout: {
      ...getAppearanceSnapshot().preferences.layout,
      isNavigationSearchVisible: false,
      isThemeSwitchVisible: false,
      isLanguageSwitchVisible: false,
    },
  });
  const header = fixture.container.querySelector("header");
  expect(header?.querySelector('[aria-label="Search pages"]')).toBeNull();
  expect(header?.querySelector(".theme-toggle")).toBeNull();
  expect(header?.querySelector('[aria-label^="Language"]')).toBeNull();
  await searchShortcut();
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).not.toBeNull());
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  expect(options).toHaveLength(fixture.frame().projection.pages.length);
  expect(options).toHaveLength(5);
  const input = await searchInput("Users");
  await vi.waitFor(() => expect(document.querySelectorAll('[role="option"]')).toHaveLength(2));
  await act(async () => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  });
  await vi.waitFor(() =>
    expect(fixture.router.state.resolvedLocation?.pathname).toBe("/settings/detail"),
  );
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).toBeNull());
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(fixture.container.querySelector("h1")),
  );
});

it("does not take a dirty Form or actual modal/owned popup focus, and filters permissions through the existing projection", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  const input = fixture.container.querySelector<HTMLInputElement>("[data-form-field] input");
  if (!input) {
    throw new Error("Expected actual business input");
  }
  await act(async () => input.focus());
  await searchShortcut();
  expect(document.querySelector('input[role="combobox"]')).toBeNull();
  expect(document.activeElement).toBe(input);
  const trigger = fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]');
  await act(async () => trigger?.click());
  expect(document.querySelector('[data-app-subpanel][role="dialog"]')).not.toBeNull();
  await searchShortcut();
  expect(document.querySelector('input[role="combobox"]')).toBeNull();
  await act(async () => fixture.frame().closeFloating());
  await fixture.setAccount({ permissions: [] });
  await act(async () => fixture.container.querySelector<HTMLElement>("h1")?.focus());
  await searchShortcut();
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).not.toBeNull());
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(3);
  // The announcing status stays mounted and empty while results are listed, and leaves the
  // dialog's flow, so they gain no empty block or gap; the empty state renders inside it only
  // when nothing matches, and the then-empty list leaves the flow instead.
  const status = document.querySelector<HTMLElement>('[role="dialog"] [role="status"]');
  const list = document.querySelector<HTMLElement>('[role="option"]')?.parentElement;
  expect(status?.getAttribute("aria-live")).toBe("polite");
  expect(status?.className).toBe("empty:absolute");
  expect(status?.matches(":empty")).toBe(true);
  expect(list?.classList.contains("empty:hidden")).toBe(true);
  expect(list?.matches(":empty")).toBe(false);
  const search = await searchInput("no such page");
  expect(document.querySelector('input[role="combobox"]')).toBe(search);
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(0);
  expect(document.querySelector('[role="dialog"] [role="status"]')).toBe(status);
  expect(status?.matches(":empty")).toBe(false);
  expect(status?.querySelector('[data-slot="empty"]')?.getAttribute("data-size")).toBe("compact");
  expect(status?.textContent).toBe("No matching pages");
  expect(list?.isConnected).toBe(true);
  expect(list?.matches(":empty")).toBe(true);
});

it("closes selecting the current page and gives a useful current h1 focus even when Router navigation is a noop", async () => {
  const fixture = await mountFrame();
  await act(async () => fixture.router.navigate({ href: "/users" }));
  const locationKey = fixture.router.state.resolvedLocation?.state.__TSR_key;
  await searchShortcut();
  const input = await searchInput("Users");
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).toBeNull());
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/users");
  expect(fixture.router.state.resolvedLocation?.state.__TSR_key).toBe(locationKey);
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(fixture.container.querySelector("h1")),
  );
});

it("returns cancelled search to its original connected focus and retires open search for pending setup", async () => {
  const fixture = await mountFrame();
  const target = fixture.container.querySelector<HTMLElement>("h1");
  await act(async () => target?.focus());
  await searchShortcut();
  const input = await searchInput("Home");
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(target));
  await searchShortcut();
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).not.toBeNull());
  await fixture.setAccount({ isPasswordSetupRequired: true });
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).toBeNull());
});

it("confirms whole reset through the actual Sheet ACK without resetting dirty business Form, Query, tabs or full URL", async () => {
  const fixture = await mountFrame({ scrollMode: "layout", isFooterVisible: true }, true);
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    themePreset: "enterprise-grid",
    form: { layout: "inline", hasColon: false },
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 14 },
      radius: { ...getAppearanceSnapshot().preferences.tokens.radius, basePx: 0 },
    },
  });
  const input = fixture.container.querySelector<HTMLInputElement>("[data-form-field] input");
  if (!input) {
    throw new Error("Expected actual business input");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "x");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.closest("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    fixture.frame().changeOpen(false);
  });
  const tabs = fixture.tabs();
  const href = fixture.router.state.resolvedLocation?.href;
  const page = fixture.queryClient.getQueryData(["frame-table"]);
  const account = getCachedAccount(fixture.queryClient);
  if (!account) {
    throw new Error("Expected authenticated owner");
  }
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      Response.json({ json: { ...account, preferences: preferencesSchema.parse({}) } }),
    );
  await act(async () =>
    fixture.container
      .querySelector<HTMLButtonElement>('[aria-label="Interface settings"]')
      ?.click(),
  );
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Restore defaults")
      ?.click(),
  );
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]')?.click(),
  );
  await vi.waitFor(() => expect(localStorage.getItem("tenon.sidebar")).toBe("expanded"));
  expect(request).toHaveBeenCalledOnce();
  expect(fixture.container.querySelector("[data-form-field] input")).toBe(input);
  expect(input.value).toBe("x");
  expect(fixture.container.textContent).toContain("Too short");
  expect(fixture.tabs()).toBe(tabs);
  expect(fixture.router.state.resolvedLocation?.href).toBe(href);
  expect(fixture.queryClient.getQueryData(["frame-table"])).toBe(page);
  expect(getCachedAccount(fixture.queryClient)?.locale).toBe(account.locale);
  expect(fixture.mounted).toHaveBeenCalledOnce();
});

it("searches the existing translated ancestor trail and navigates a deep page by primitive pointer selection", async () => {
  const fixture = await mountFrame();
  await searchShortcut();
  await searchInput("System Users");
  await vi.waitFor(() => expect(document.querySelectorAll('[role="option"]')).toHaveLength(2));
  const deep = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) =>
    option.textContent?.includes("System / System"),
  );
  expect(deep).not.toBeUndefined();
  await act(async () => deep?.click());
  await vi.waitFor(() =>
    expect(fixture.router.state.resolvedLocation?.pathname).toBe("/settings/detail"),
  );
  await vi.waitFor(() => expect(document.querySelector('input[role="combobox"]')).toBeNull());
});

it("associates an Auto tab-height number field with actual body height and preserves the same control through geometry changes", async () => {
  const fixture = await mountFrame();
  const request = vi.spyOn(globalThis, "fetch");
  await act(async () =>
    fixture.container
      .querySelector<HTMLButtonElement>('[aria-label="Interface settings"]')
      ?.click(),
  );
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Layout")
      ?.click(),
  );
  const row = [...document.querySelectorAll<HTMLElement>("[data-settings-row]")].find(
    (element) => element.querySelector("[data-settings-label]")?.textContent === "Tab height",
  );
  const numberInput = row?.querySelector<HTMLInputElement>("input");
  if (!numberInput) {
    throw new Error("Expected tab-height number field");
  }
  const ids = numberInput.getAttribute("aria-describedby");
  function describedText() {
    return (numberInput?.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  }
  expect(describedText()).toContain("Auto");
  expect(describedText()).toContain("Actual 40 px");
  expect(describedText()).toContain("tab body");
  await act(async () => {
    tabBodyHeight = 78;
    for (const notify of resizeListeners) {
      notify();
    }
  });
  expect(row?.querySelector("input")).toBe(numberInput);
  expect(numberInput.getAttribute("aria-describedby")).toBe(ids);
  expect(describedText()).toContain("Actual 78 px");
  expect(fixture.frame().layout.tabHeight).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("covers real search options with the shared absolute coarse floor at root14 while keeping primitive selection", async () => {
  const fixture = await mountFrame();
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 14 },
    },
  });
  await searchShortcut();
  await searchInput("Users");
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')].filter(
    (option) => !option.closest("[hidden], [inert], [data-closed]"),
  );
  expect(options).toHaveLength(2);
  const css = readFileSync("src/styles.css", "utf8");
  const selectors = [...css.matchAll(/@media\s*\(pointer:\s*coarse\)\s*\{([\s\S]*?)\n\}/g)].flatMap(
    (block) =>
      [...(block[1] ?? "").matchAll(/([^{}]+)\{[^{}]*min-height:\s*44px;[^{}]*\}/g)].flatMap(
        (rule) =>
          (rule[1] ?? "")
            .trim()
            .split(",")
            .map((selector) => selector.trim()),
      ),
  );
  expect(options.every((option) => selectors.some((selector) => option.matches(selector)))).toBe(
    true,
  );
  await act(async () => options[1]?.click());
  await vi.waitFor(() =>
    expect(fixture.router.state.resolvedLocation?.pathname).toBe("/settings/detail"),
  );
});

it("marks stored and live drafts with a decorative dot before the title in every tab style", async () => {
  const fixture = await mountFrame();
  const store = fixture.tabs();
  // A live draft: the shown page holds a dirty form that leaving would retain.
  const live = store.getState().registerDraftForm("form");
  await act(async () => live?.setLive(true));
  // A stored draft, kept with the Roles tab after its page was left.
  await act(async () => fixture.router.navigate({ href: "/roles" }));
  await vi.waitFor(() =>
    expect(fixture.container.querySelector('[data-page-tab="/roles"]')).not.toBeNull(),
  );
  const stored = store.getState().registerDraftForm("form");
  await act(async () => {
    stored?.put({ fields: new Map([["name", "Roles draft"]]) });
    stored?.unregister();
  });
  expect(stored?.path).toBe("/roles");
  function dot(path: string) {
    return fixture.container.querySelector(`[data-page-tab="${path}"] [data-tab-draft]`);
  }
  const styles = ["browser", "solid", "underline"] as const;
  expect(styles).toHaveLength(3);
  for (const tabStyle of styles) {
    await fixture.setLayout({ tabStyle });
    for (const [path, title] of [
      ["/users", "Users"],
      ["/roles", "System"],
    ] as const) {
      const mark = dot(path);
      expect({ tabStyle, path, hasDot: mark !== null }).toStrictEqual({
        tabStyle,
        path,
        hasDot: true,
      });
      expect(mark?.getAttribute("aria-hidden")).toBe("true");
      expect(mark?.className).toBe("page-tab-draft");
      // The dot precedes the title inside the activation control, whose name stays the title.
      expect(mark?.parentElement?.getAttribute("aria-label")).toBe(title);
      expect(mark?.nextElementSibling?.textContent).toBe(title);
    }
    expect(dot("/")).toBeNull();
  }
  await act(async () => live?.setLive(false));
  expect(dot("/users")).toBeNull();
  expect(dot("/roles")).not.toBeNull();
});
