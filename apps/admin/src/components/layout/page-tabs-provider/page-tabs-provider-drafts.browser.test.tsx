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
import { Fragment, useLayoutEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
// The test page's own address, restored after a test drives the real browser history.
const testPageUrl = window.location.href;
let tabs: PageTabsStore | undefined;
const cleanups: (() => void)[] = [];

afterEach(() => {
  tabs = undefined;
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  window.history.replaceState({}, "", testPageUrl);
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
      path: "system/users",
      component: () => <PageForm page="users" />,
      staticData: { title: "navigation.users" },
    }),
    createRoute({
      getParentRoute: () => app,
      path: "system/roles",
      component: () => <PageForm page="roles" />,
      staticData: { title: "navigation.roles" },
    }),
    createRoute({
      getParentRoute: () => app,
      path: "system/logs",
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
  window.history.replaceState({}, "", "/system/logs");
  const history = createBrowserHistory({ window });
  cleanups.push(() => history.destroy());
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren(routes)]),
    history,
    context: { queryClient, i18n },
  });
  await router.load();
  await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.poll(() => tabs).toBeDefined();
  const store = tabs;
  if (!store) {
    throw new Error("Expected the real page tabs");
  }
  // Opens a page as a link does and waits for its tab.
  const open = async (href: string) => {
    await router.navigate({ href });
    const { pathname } = new URL(href, "http://localhost");
    await expect.poll(() => tabPaths(store)).toContain(pathname);
  };
  // Leaves the page with unsaved input, which its tab keeps.
  const draft = async (href: string, value: string) => {
    await open(href);
    await userEvent.fill(nameField(), value);
    await open("/system/logs");
  };
  return { router, store, open, draft };
}

// The shown page's one name field.
function nameField() {
  return page.getByRole("textbox", { name: / name$/ });
}
const prompt = page.getByRole("alertdialog");
// The one open prompt's title, text and actions, once it has taken focus.
async function expectPrompt(title: string, description: string, actions: string[]) {
  await expect.element(prompt).toHaveAccessibleName(title);
  await expect.element(prompt).toHaveAccessibleDescription(description);
  expect(
    prompt
      .getByRole("button")
      .elements()
      .map((button) => button.textContent),
  ).toStrictEqual(actions);
  await expect.element(prompt.getByRole("button").first()).toHaveFocus();
}
async function answer(label: string) {
  await userEvent.click(prompt.getByRole("button", { name: label }));
  await expect.poll(() => prompt.elements()).toHaveLength(0);
}
function tabPaths(store: PageTabsStore) {
  return store.getState().tabs.map((tab) => tab.path);
}

it("names the drafted tabs a close or background Refresh would drop; Cancel keeps them and Close and discard drops them", async () => {
  const { router, store, draft } = await mount();
  await draft("/system/users", "Users draft");
  expect(store.getState().draftPaths).toStrictEqual(["/system/users"]);

  void store.getState().closeTabs("/system/users", "one");
  await expectPrompt("Close “Users”?", "This tab has unsaved changes. They won't be saved.", [
    "Cancel",
    "Close and discard",
  ]);
  await answer("Cancel");
  expect(tabPaths(store)).toStrictEqual(["/", "/system/logs", "/system/users"]);
  expect(store.getState().draftPaths).toStrictEqual(["/system/users"]);

  // Closing several tabs counts them and names the drafted ones.
  void store.getState().closeTabs("/system/logs", "all");
  await expectPrompt("Close 2 tabs?", "“Users” has unsaved changes. They won't be saved.", [
    "Cancel",
    "Close and discard",
  ]);
  await answer("Cancel");
  // A background tab's Refresh asks with the shared discard copy before its draft could replay.
  void store.getState().refreshTab("/system/users");
  await expectPrompt("Discard changes?", "What you've entered won't be saved.", [
    "Keep editing",
    "Discard",
  ]);
  await answer("Keep editing");
  // The prompt came before any navigation: Logs is still shown.
  expect(router.state.location.pathname).toBe("/system/logs");
  await expect.element(page.getByText("Logs page")).toBeVisible();
  expect(tabPaths(store)).toStrictEqual(["/", "/system/logs", "/system/users"]);
  expect(store.getState().draftPaths).toStrictEqual(["/system/users"]);

  void store.getState().closeTabs("/system/users", "one");
  await expect.element(prompt.getByRole("button").first()).toHaveFocus();
  await answer("Close and discard");
  await expect.poll(() => tabPaths(store)).toStrictEqual(["/", "/system/logs"]);
  expect(store.getState().draftPaths).toStrictEqual([]);

  // Two drafted tabs are named in one list.
  await draft("/system/users", "Users draft");
  await draft("/system/roles", "Roles draft");
  void store.getState().closeTabs("/system/logs", "all");
  await expectPrompt(
    "Close 3 tabs?",
    "“Users” and “Roles” have unsaved changes. They won't be saved.",
    ["Cancel", "Close and discard"],
  );
  await answer("Cancel");
  expect(store.getState().draftPaths).toStrictEqual(["/system/users", "/system/roles"]);
});

it("asks once before refreshing the shown tab with a live or section-stored draft, and drops it", async () => {
  const { store, open } = await mount();
  // The shown tab with a live draft asks through the page guard, once.
  await open("/system/users");
  await userEvent.fill(nameField(), "Live draft");
  void store.getState().refreshTab("/system/users");
  await expect.element(prompt).toHaveAccessibleName("Discard changes?");
  expect(prompt.elements()).toHaveLength(1);
  await answer("Discard");
  await expect.poll(() => store.getState().refreshEpoch).toBe(1);
  await expect.element(nameField()).toHaveValue("users original");

  // The shown tab whose section left a stored draft asks too, and Refresh drops it.
  await open("/settings");
  await userEvent.fill(nameField(), "Settings draft");
  await open("/settings?section=other");
  await expect.poll(() => store.getState().draftPaths).toStrictEqual(["/settings"]);
  void store.getState().refreshTab("/settings");
  await expect.element(prompt).toHaveAccessibleName("Discard changes?");
  expect(prompt.elements()).toHaveLength(1);
  await answer("Discard");
  await expect.poll(() => store.getState().refreshEpoch).toBe(2);
  expect(store.getState().draftPaths).toStrictEqual([]);
});

it("moves focus to Cancel before the close prompt hides its focused outside opener", async () => {
  const { store, draft, open } = await mount();
  await draft("/system/users", "Users draft");
  await open("/system/roles");
  // The shown page's field keeps focus while a background drafted tab's close asks.
  await userEvent.click(nameField());
  const opener = nameField().element();
  expect(document.activeElement).toBe(opener);
  const nativeSetAttribute = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "setAttribute",
  )?.value;
  if (typeof nativeSetAttribute !== "function") {
    throw new Error("Expected native attribute writes");
  }
  const focusedAtHide: (Element | null)[] = [];
  // Observe the modal's real hide boundary while preserving every attribute write unchanged.
  const attributes = vi.spyOn(Element.prototype, "setAttribute").mockImplementation(function (
    this: Element,
    name,
    value,
  ) {
    if (name === "aria-hidden" && value === "true" && this.contains(opener)) {
      focusedAtHide.push(document.activeElement);
    }
    Reflect.apply(nativeSetAttribute, this, [name, value]);
  });
  try {
    void store.getState().closeTabs("/system/users", "one");
    await expect.element(prompt).toHaveAccessibleName("Close “Users”?");
    const cancel = prompt.getByRole("button", { name: "Cancel", exact: true }).element();
    expect(focusedAtHide.length).toBeGreaterThan(0);
    expect(focusedAtHide).toStrictEqual(focusedAtHide.map(() => cancel));
  } finally {
    attributes.mockRestore();
  }
  await answer("Cancel");
  expect(store.getState().draftPaths).toStrictEqual(["/system/users"]);
});

it("raises the native leave prompt while any stored or live draft exists", async () => {
  const { store, draft, open } = await mount();
  // A real unload would end the test page, so the event the page listens for is dispatched and
  // the listener's answer read from it.
  function isUnloadPrevented() {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  expect(isUnloadPrevented()).toBe(false);
  await draft("/system/users", "Users draft");
  expect(isUnloadPrevented()).toBe(true);
  void store.getState().closeTabs("/system/users", "one");
  await expect.element(prompt.getByRole("button").first()).toHaveFocus();
  await answer("Close and discard");
  await expect.poll(() => store.getState().draftPaths).toStrictEqual([]);
  expect(isUnloadPrevented()).toBe(false);
  await open("/system/roles");
  await userEvent.fill(nameField(), "Live draft");
  await expect.poll(isUnloadPrevented).toBe(true);
});
