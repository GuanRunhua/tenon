// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { act, Fragment, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonFormUnsavedChangesWarning } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { useActivePagePath, usePageTabs, usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { PageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { PageTabsProvider } from "./page-tabs-provider.tsx";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000093",
  name: "Tab draft reviewer",
  email: "tab-drafts@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
// Only another section unmounts the settings form, as the settings template's General.
const SECTION_WARNING: TenonFormUnsavedChangesWarning = {
  affects: (target) =>
    target.kind !== "navigation" ||
    target.next.pathname !== target.current.pathname ||
    (target.next.search.section ?? "general") !== "general",
};
let root: ReturnType<typeof createRoot> | undefined;
let tabs: PageTabsStore | undefined;
const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  tabs = undefined;
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// A real protected page form named after its page.
function PageForm({ page, section }: { page: string; section?: boolean }) {
  const form = useForm({ defaultValues: { name: `${page} original` }, onSubmit: () => {} });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} warnWhenUnsavedChanges={section ? SECTION_WARNING : true}>
      <TenonFormInput name="name" label={`${page} name`} />
    </TenonForm>
  );
}
function SettingsSections() {
  const section = useRouterState({
    select: (state) => new URLSearchParams(state.location.searchStr).get("section"),
  });
  return section === null ? <PageForm page="settings" section /> : <p>Other section</p>;
}

// The signed-in layout's tab owner with its tab bar shown; pages remount by path and Refresh.
function Session() {
  const store = usePageTabsStore();
  const path = useActivePagePath();
  const epoch = usePageTabs((state) => state.refreshEpoch);
  useLayoutEffect(() => {
    tabs = store;
  }, [store]);
  useLayoutEffect(() => store.getState().registerTabBar(), [store]);
  return (
    <Fragment key={`${path}:${epoch}`}>
      <Outlet />
    </Fragment>
  );
}

async function mount() {
  const i18n = createI18n();
  const queryClient = new QueryClient();
  setCachedAccount(queryClient, ACCOUNT);
  const base = createRootRouteWithContext<{
    queryClient: QueryClient;
    i18n: ReturnType<typeof createI18n>;
  }>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: ACCOUNT }),
    component: () => (
      <PageTabsProvider>
        <Session />
      </PageTabsProvider>
    ),
  });
  const routes = [
    createRoute({
      getParentRoute: () => app,
      path: "users",
      component: () => <PageForm page="users" />,
      staticData: { title: "navigation.users" },
    }),
    createRoute({
      getParentRoute: () => app,
      path: "roles",
      component: () => <PageForm page="roles" />,
      staticData: { title: "navigation.roles" },
    }),
    createRoute({
      getParentRoute: () => app,
      path: "logs",
      component: () => <p>Logs page</p>,
      staticData: { title: "navigation.auditLogs" },
    }),
    createRoute({
      getParentRoute: () => app,
      path: "settings",
      component: SettingsSections,
      staticData: { title: "navigation.systemGroup" },
    }),
  ];
  window.history.replaceState({}, "", "/logs");
  const history = createBrowserHistory({ window });
  cleanups.push(() => history.destroy());
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren(routes)]),
    history,
    context: { queryClient, i18n },
  });
  await router.load();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(tabs).toBeDefined());
  const store = tabs;
  if (!store) {
    throw new Error("Expected the real page tabs");
  }
  // Opens a page as a link does and waits for its tab.
  const open = async (href: string) => {
    await act(async () => router.navigate({ href }));
    const { pathname } = new URL(href, "http://localhost");
    await settle(() => expect(store.getState().tabs.map((tab) => tab.path)).toContain(pathname));
  };
  // Leaves the page with unsaved input, which its tab keeps.
  const draft = async (href: string, value: string) => {
    await open(href);
    await type(value);
    await open("/logs");
  };
  return { router, store, open, draft };
}

async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
async function type(value: string) {
  const element = document.querySelector('input[name="name"]');
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Expected the page form");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function prompts() {
  return [...document.querySelectorAll('[role="alertdialog"][data-open]')];
}
// The one open prompt's title, text and actions, once it has taken focus.
async function readPrompt() {
  await settle(() => expect(prompts()).toHaveLength(1));
  const [dialog] = prompts();
  const buttons = [...(dialog?.querySelectorAll("button") ?? [])];
  await settle(() => expect(document.activeElement).toBe(buttons[0]));
  return {
    title: dialog?.querySelector("h2")?.textContent,
    description: dialog?.querySelector("p")?.textContent,
    actions: buttons.map((button) => button.textContent),
  };
}
async function answer(label: string) {
  const button = [...(prompts()[0]?.querySelectorAll("button") ?? [])].find(
    (element) => element.textContent === label,
  );
  if (!button) {
    throw new Error(`Expected ${label}`);
  }
  await act(async () => button.click());
  await settle(() => expect(prompts()).toHaveLength(0));
}
function tabPaths(store: PageTabsStore) {
  return store.getState().tabs.map((tab) => tab.path);
}
function nameValue() {
  return document.querySelector<HTMLInputElement>('input[name="name"]')?.value;
}

it("names a closing background tab with unsaved input; Cancel keeps it and Close and discard drops it", async () => {
  const { store, draft } = await mount();
  await draft("/users", "Users draft");
  expect(store.getState().draftPaths).toStrictEqual(["/users"]);

  void store.getState().closeTabs("/users", "one");
  expect(await readPrompt()).toStrictEqual({
    title: "Close “Users”?",
    description: "This tab has unsaved changes. They won't be saved.",
    actions: ["Cancel", "Close and discard"],
  });
  await answer("Cancel");
  expect(tabPaths(store)).toStrictEqual(["/", "/logs", "/users"]);
  expect(store.getState().draftPaths).toStrictEqual(["/users"]);

  void store.getState().closeTabs("/users", "one");
  await readPrompt();
  await answer("Close and discard");
  await settle(() => expect(tabPaths(store)).toStrictEqual(["/", "/logs"]));
  expect(store.getState().draftPaths).toStrictEqual([]);
});

it("closes the shown tab with a live draft after one named prompt, without the discard prompt", async () => {
  const { router, store, open } = await mount();
  await open("/users");
  await type("Users draft");
  void store.getState().closeTabs("/users", "one");
  expect((await readPrompt()).title).toBe("Close “Users”?");
  await answer("Close and discard");
  await settle(() => expect(router.state.location.pathname).toBe("/logs"));
  expect(prompts()).toHaveLength(0);
  expect(tabPaths(store)).toStrictEqual(["/", "/logs"]);
  expect(store.getState().draftPaths).toStrictEqual([]);
});

it("asks once for Close others and Close all, naming the drafted tabs", async () => {
  const { router, store, draft, open } = await mount();
  await draft("/users", "Users draft");
  await open("/roles");
  await type("Roles draft");

  void store.getState().closeTabs("/roles", "all");
  expect(await readPrompt()).toStrictEqual({
    title: "Close 3 tabs?",
    description: "“Users” and “Roles” have unsaved changes. They won't be saved.",
    actions: ["Cancel", "Close and discard"],
  });
  await answer("Cancel");
  expect(tabPaths(store)).toStrictEqual(["/", "/logs", "/users", "/roles"]);
  expect(nameValue()).toBe("Roles draft");

  void store.getState().closeTabs("/logs", "others");
  expect(await readPrompt()).toMatchObject({ title: "Close 2 tabs?" });
  await answer("Close and discard");
  await settle(() => expect(router.state.location.pathname).toBe("/logs"));
  expect(prompts()).toHaveLength(0);
  expect(tabPaths(store)).toStrictEqual(["/", "/logs"]);
  expect(store.getState().draftPaths).toStrictEqual([]);
});

it("confirms Refresh of a drafted tab with the discard prompt and drops the draft on Discard", async () => {
  const { router, store, draft, open } = await mount();
  // A background tab: asked before it is shown, so its draft never replays.
  await draft("/users", "Users draft");
  void store.getState().refreshTab("/users");
  expect(await readPrompt()).toStrictEqual({
    title: "Discard changes?",
    description: "What you've entered won't be saved.",
    actions: ["Keep editing", "Discard"],
  });
  await answer("Keep editing");
  expect(router.state.location.pathname).toBe("/logs");
  void store.getState().refreshTab("/users");
  await readPrompt();
  await answer("Discard");
  await settle(() => expect(nameValue()).toBe("users original"));
  expect(store.getState().draftPaths).toStrictEqual([]);

  // The shown tab with a live draft asks through the page guard, once.
  await type("Live draft");
  void store.getState().refreshTab("/users");
  expect((await readPrompt()).title).toBe("Discard changes?");
  await answer("Discard");
  await settle(() => expect(store.getState().refreshEpoch).toBe(2));
  expect(nameValue()).toBe("users original");

  // The shown tab whose section left a stored draft asks too, and Refresh drops it.
  await open("/settings");
  await type("Settings draft");
  await open("/settings?section=other");
  expect(store.getState().draftPaths).toStrictEqual(["/settings"]);
  void store.getState().refreshTab("/settings");
  expect((await readPrompt()).title).toBe("Discard changes?");
  await answer("Discard");
  await settle(() => expect(store.getState().refreshEpoch).toBe(3));
  expect(store.getState().draftPaths).toStrictEqual([]);
});

it("raises the native leave prompt while any stored or live draft exists", async () => {
  const { store, draft, open } = await mount();
  function isUnloadPrevented() {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  expect(isUnloadPrevented()).toBe(false);
  await draft("/users", "Users draft");
  expect(isUnloadPrevented()).toBe(true);
  void store.getState().closeTabs("/users", "one");
  await readPrompt();
  await answer("Close and discard");
  await settle(() => expect(store.getState().draftPaths).toStrictEqual([]));
  expect(isUnloadPrevented()).toBe(false);
  await open("/roles");
  await type("Live draft");
  expect(isUnloadPrevented()).toBe(true);
});
