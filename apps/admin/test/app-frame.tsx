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
import { Profiler, useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { AppLayout } from "#/components/layout/app-layout/app-layout.tsx";
import { useAppFrame } from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/tenon-table.tsx";
import { Input } from "#/components/ui/input.tsx";
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { getAccountAbility } from "#/routes/_app/-utils/account-ability.util.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

// The shared harness of the split AppLayout browser tests: the real frame inside real Router,
// Query, page tabs and appearance, around a business page with a validated form and an optional
// Tenon Table. Layout, media queries, scrolling and animations are the browser's own.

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
const FORM_SCHEMA = z.object({ name: z.string().min(3, "Too short") });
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

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;

export type FrameOptions = {
  // Renders a Tenon Table with its full-screen tool below the form.
  hasTable?: boolean;
  // Preloads a route when its link is hovered or focused, as the Admin router does.
  preload?: boolean;
  // Adds this many Home-group menu items, for long menus.
  extraMenus?: number;
  // Renders each route through PageContainer instead of the plain fixture page.
  page?: { fill: boolean };
  // Adds a Home-group menu item whose name is too long for the expanded sidebar.
  hasLongMenu?: boolean;
  // Also validates the business form on change. A submit error alone clears when the field
  // blurs, as it does when a real press opens Settings; by default a blur shows in the error.
  validatesOnChange?: boolean;
  width?: number;
  height?: number;
};

const ROOT_ATTRIBUTES = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
const routers: { history: { destroy: () => void } }[] = [];
const caches: QueryClient[] = [];
let mounts = 0;

// Each split file calls this after every test.
export async function resetFrame() {
  await setReducedMotion("reduce");
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  for (const router of routers.splice(0)) {
    router.history.destroy();
  }
  for (const cache of caches.splice(0)) {
    cache.clear();
  }
  applyAccountAppearance(null);
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const name of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(name);
  }
  for (const { name, value } of ROOT_ATTRIBUTES) {
    document.documentElement.setAttribute(name, value);
  }
}

// Replaces every emulated media feature, so the colour scheme keeps Playwright's default.
export async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  await expect
    .poll(() => matchMedia("(prefers-reduced-motion: reduce)").matches)
    .toBe(value === "reduce");
}

// Resizes the page and waits until the media queries that pick the frame band follow.
// The desktop sidebar's open state, as SidebarProvider renders it.
export function isSidebarExpanded() {
  return (
    document.querySelector<HTMLElement>('[data-slot="sidebar"][data-state]')?.dataset.state ===
    "expanded"
  );
}

export async function resizeTo(width: number, height = innerHeight) {
  await page.viewport(width, height);
  await expect.poll(() => innerWidth).toBe(width);
  await expect.poll(() => innerHeight).toBe(height);
}

export async function mountFrame(
  layout: Partial<LayoutPreferences> = {},
  options: FrameOptions = {},
) {
  const { hasTable = false, extraMenus = 0, hasLongMenu = false } = options;
  await resizeTo(options.width ?? 1440, options.height ?? 800);
  // The real pointer stays where the previous test left it, another file's included, and would
  // hover whatever mounts under it.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  const i18n = createI18n();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  caches.push(queryClient);
  let account: Account = {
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
  // Runs on a preload as well as a navigation, so a test can see that hovering preloaded Roles.
  const loadedRoles = vi.fn<() => void>();
  let currentFrame: ReturnType<typeof useAppFrame> | undefined;
  let currentConfig: ReturnType<typeof useTenonConfig> | undefined;
  let tabs: ReturnType<typeof usePageTabsStore> | undefined;
  // React Profiler commits under the fixture page and its table: anything that re-rendered there.
  const renders = { page: 0, table: 0 };
  const countPageRender = () => {
    renders.page += 1;
  };
  const countTableRender = () => {
    renders.table += 1;
  };
  function ExamplePage() {
    const appFrame = useAppFrame();
    const config = useTenonConfig();
    const pageTabs = usePageTabsStore();
    useEffect(() => {
      currentFrame = appFrame;
      currentConfig = config;
      tabs = pageTabs;
    }, [appFrame, config, pageTabs]);
    useEffect(() => {
      mounted();
    }, []);
    const form = useForm({
      defaultValues: { name: "Initial" },
      validators: {
        onSubmit: FORM_SCHEMA,
        onChange: options.validatesOnChange ? FORM_SCHEMA : undefined,
      },
      onSubmit: ({ value }) => {
        submitted(value);
      },
    });
    if (options.page) {
      return (
        <PageContainer header={{ title: "Frame page" }} content={{ fill: options.page.fill }}>
          <section aria-label="Filled card" className="min-h-0 grow basis-0" />
        </PageContainer>
      );
    }
    return (
      <>
        <Profiler id="page" onRender={countPageRender}>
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
        </Profiler>
        {hasTable && (
          <Profiler id="table" onRender={countTableRender}>
            <TableFixture />
          </Profiler>
        )}
        {/* Room for the page scroll owner to scroll. */}
        <div aria-hidden="true" style={{ height: 1600 }} />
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
    beforeLoad: () => ({ me: account, ability: getAccountAbility(account.permissions) }),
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
    path: "system/users",
    component: ExamplePage,
    staticData: {
      title: "navigation.users",
      nav: { icon: RiTeamLine, group: "system", order: 0, permission: "user.read" },
    },
  });
  const roles = createRoute({
    getParentRoute: () => app,
    path: "system/roles",
    loader: () => {
      loadedRoles();
    },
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
  const longName = hasLongMenu
    ? [
        createRoute({
          getParentRoute: () => app,
          path: "long-name",
          component: ExamplePage,
          staticData: {
            title: "navigation.notFoundDescription",
            nav: { icon: RiTeamLine, group: "home", order: extraMenus + 1 },
          },
        }),
      ]
    : [];
  mounts += 1;
  const mountId = mounts;
  const router = createRouter({
    routeTree: base.addChildren([
      app.addChildren([
        home,
        ...longMenu,
        ...longName,
        users,
        roles,
        settings.addChildren([overview, detail]),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/system/users?q=retained"] }),
    context: { queryClient, i18n },
    scrollRestoration: true,
    // Router keeps one module-wide offset cache; the mount prefix keeps tests from sharing it while
    // each href keeps its own entry, as in the app.
    getScrollRestorationKey: (location) => `${mountId}:${location.href}`,
    scrollToTopSelectors: ['[data-scroll-restoration-id="main-content"]'],
    defaultPreload: options.preload ? "intent" : false,
    defaultPreloadStaleTime: 0,
  });
  routers.push(router);
  await router.load();
  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <PreferenceConfigProvider>
          <RouterProvider router={router} />
        </PreferenceConfigProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.poll(() => currentFrame !== undefined && tabs !== undefined).toBe(true);
  // Resolves once the page has rendered with the changed account.
  async function publish(next: Account) {
    const before = currentConfig;
    const isChanged = JSON.stringify(next.preferences) !== JSON.stringify(account.preferences);
    account = next;
    setCachedAccount(queryClient, account);
    applyAccountAppearance(account);
    if (isChanged) {
      await expect.poll(() => currentConfig !== before).toBe(true);
    }
  }
  async function setAppearance(patch: Parameters<typeof preferencesSchema.parse>[0]) {
    await publish({ ...account, preferences: preferencesSchema.parse(patch) });
  }
  return {
    renders: () => ({ ...renders }),
    loadedRoles,
    container: screen.container,
    screen,
    router,
    mounted,
    submitted,
    setAppearance,
    preferences: () => account.preferences,
    async setLayout(patch: Partial<LayoutPreferences>) {
      await setAppearance({
        ...account.preferences,
        layout: { ...account.preferences.layout, ...patch },
      });
    },
    async setAccount(patch: Partial<Account>) {
      account = { ...account, ...patch };
      setCachedAccount(queryClient, account);
      applyAccountAppearance(account);
      await router.invalidate();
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
    // The pages the tab strip shows, in order.
    stripTabs: () =>
      [...screen.container.querySelectorAll("[data-page-tab]")].map((tab) =>
        tab.getAttribute("data-page-tab"),
      ),
  };
}

export type Frame = Awaited<ReturnType<typeof mountFrame>>;
