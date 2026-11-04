// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { Route } from "./detail.tsx";

let root: ReturnType<typeof createRoot> | undefined;
let router: ReturnType<typeof getRouter> | undefined;
let tabs: ReturnType<typeof usePageTabsStore> | undefined;
const cleanups: (() => void)[] = [];
const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000097",
  name: "Template reviewer",
  email: "templates@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};

afterEach(async () => {
  await act(async () => root?.unmount());
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  root = undefined;
  router = undefined;
  tabs = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The actual generated route inside the signed-in app layout, with its page tab store captured.
async function mount(href: string, heading: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  for (const method of ["scrollTo", "scrollBy"]) {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, method);
    Object.defineProperty(HTMLElement.prototype, method, { configurable: true, value() {} });
    cleanups.push(() => {
      if (descriptor) {
        Object.defineProperty(HTMLElement.prototype, method, descriptor);
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, method);
      }
    });
  }
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1200, 800),
  );
  const head = routeTree.options.head;
  routeTree.update({ head: () => ({ links: [{ rel: "stylesheet", href: "/src/styles.css" }] }) });
  cleanups.push(() => routeTree.update({ head }));
  const Component = Route.options.component;
  if (!Component) {
    throw new Error("Expected the detail template component");
  }
  const CapturePage = () => {
    const store = usePageTabsStore();
    useEffect(() => {
      tabs = store;
    }, [store]);
    return <Component />;
  };
  Route.update({ component: CapturePage });
  cleanups.push(() => Route.update({ component: Component }));
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    history: createMemoryHistory({ initialEntries: ["/", href] }),
    context: instance.options.context,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, ACCOUNT);
  await instance.load();
  root = createRoot(document);
  await act(async () => root?.render(<RouterProvider router={instance} />));
  await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe(heading));
  return instance;
}

function control(selector: string, label: string) {
  const element = [...document.querySelectorAll<HTMLElement>(selector)].find(
    (candidate) => candidate.textContent === label,
  );
  if (!element) {
    throw new Error(`Expected ${label}`);
  }
  return element;
}

it("names the page, document and tab with the record alone and puts its status tag beside it", async () => {
  await mount("/demo/templates/detail", "Alex Morgan");
  const heading = document.querySelector("main h1");
  expect(heading?.nextElementSibling?.textContent).toBe("Active");
  expect(document.title).toBe("Alex Morgan · Tenon Admin");
  await vi.waitFor(() =>
    expect(tabs?.getState().titles).toHaveProperty(["/demo/templates/detail"], "Alex Morgan"),
  );
  expect(document.querySelector("main")?.textContent).toContain(
    "alex.morgan@example.test · Last signed in 2 hours ago",
  );
  // Overview: two field cards beside the history card.
  expect(
    [...document.querySelectorAll("main section h2")].map((title) => title.textContent),
  ).toStrictEqual(["Basic information", "Roles and security", "Activity"]);
  expect(document.querySelectorAll("main dl")).toHaveLength(2);
  expect(document.querySelectorAll("main ol > li")).toHaveLength(4);
});

it("keeps Edit as a button and puts the other actions, grouped and confirmed, in More", async () => {
  await mount("/demo/templates/detail", "Alex Morgan");
  expect(control("main button", "Edit")).not.toBeNull();
  const more = document.querySelector<HTMLButtonElement>('main button[aria-label="More actions"]');
  await act(async () => more?.click());
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  expect(
    [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map(
      (item) => item.textContent,
    ),
  ).toStrictEqual(["Reset sign-in methods", "Sign out all devices", "Disable"]);
  expect(document.querySelectorAll('[role="menu"] [role="separator"]')).toHaveLength(1);
  await act(async () => control('[role="menuitem"]', "Disable").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"] h2')?.textContent).toBe(
      "Disable Alex Morgan?",
    ),
  );
  // The sample writes nothing until the confirmation is accepted.
  expect(document.querySelector("main h1")?.nextElementSibling?.textContent).toBe("Active");
  await act(async () => control('[role="alertdialog"] button', "Disable").click());
  await vi.waitFor(() =>
    expect(document.querySelector("main h1")?.nextElementSibling?.textContent).toBe("Disabled"),
  );
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
  await act(async () => more?.click());
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  expect(document.querySelector('[role="menu"]')?.textContent).toContain("Enable");
});

it("renders More through the shared actions menu, which returns focus after a confirmation", async () => {
  await mount("/demo/templates/detail", "Alex Morgan");
  const more = document.querySelector<HTMLButtonElement>('main button[aria-label="More actions"]');
  await act(async () => more?.click());
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  // The shared menu's reduced-motion popup and coarse-pointer item height.
  const menu = document.querySelector('[role="menu"]');
  expect(menu?.className).toContain("motion-reduce:data-open:animate-none");
  const items = [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])];
  expect(items).toHaveLength(3);
  expect(items.every((item) => item.className.includes("pointer-coarse:min-h-11"))).toBe(true);
  // Selecting focuses the trigger first, so the confirmation returns focus to it.
  await act(async () => control('[role="menuitem"]', "Reset sign-in methods").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"] h2')?.textContent).toBe(
      "Reset Alex Morgan's sign-in methods?",
    ),
  );
  await act(async () => control('[role="alertdialog"] button', "Cancel").click());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(more));
});

it("selects the views through ?tab= and keeps the overview at the bare address", async () => {
  const instance = await mount("/demo/templates/detail", "Alex Morgan");
  const viewNames = [...document.querySelectorAll('main [role="tab"]')].map(
    (tab) => tab.textContent,
  );
  expect(viewNames).toStrictEqual(["Overview", "Signed-in devices", "Activity"]);
  await act(async () => control('main [role="tab"]', "Signed-in devices").click());
  await vi.waitFor(() => expect(instance.state.location.search).toHaveProperty("tab", "devices"));
  expect(document.querySelector("main dl")?.textContent).toContain("Chrome · macOS");
  await act(async () => control('main [role="tab"]', "Overview").click());
  await vi.waitFor(() => expect(instance.state.location.href).toBe("/demo/templates/detail"));
  const viewAll = control("main a", "View all");
  expect(viewAll.getAttribute("href")).toBe("/demo/templates/detail?tab=activity");
});

it("loads under a generic title without the record's tag, actions or views", async () => {
  await mount("/demo/templates/detail?state=loading", "Member details");
  expect(document.title).toBe("Member details · Tenon Admin");
  expect(document.querySelector("main h1")?.nextElementSibling).toBeNull();
  expect(document.querySelector('main button[aria-label="More actions"]')).toBeNull();
  expect(document.querySelector('main [role="tablist"]')).toBeNull();
  expect(document.querySelector('main [aria-busy="true"]')).not.toBeNull();
});

it("shows a missing or forbidden record through RouteError as the page's TenonResult", async () => {
  // The thrown API errors carry their references; only the denial has a request ID. The parent
  // crumb is the Page templates menu parent, which has no page, so the way back is Home.
  const cases = [
    {
      state: "missing",
      heading: "This item can't be found",
      status: "404",
      reference: "Error 10003",
      requestId: false,
    },
    {
      state: "forbidden",
      heading: "You don't have access",
      status: "403",
      reference: "Error 10002",
      requestId: true,
    },
  ] as const;
  expect(cases).toHaveLength(2);
  for (const { state, heading, status, reference, requestId } of cases) {
    await mount(`/demo/templates/detail?state=${state}`, heading);
    expect(document.title).toBe(`${heading} · Tenon Admin`);
    expect(document.querySelectorAll("main h1")).toHaveLength(1);
    const result = document.querySelector(`main [data-status="${status}"]`);
    expect(result).not.toBeNull();
    expect(result?.textContent).toContain(reference);
    expect(result?.textContent?.includes("req_01JAB2E5H8K1M4P7R0T3V6XYZB")).toBe(requestId);
    expect(control("main a", "Go to Home").getAttribute("href")).toBe("/");
    expect(document.querySelector('main button[aria-label="More actions"]')).toBeNull();
    expect(document.querySelector('main [role="alert"]')).toBeNull();
    await act(async () => root?.unmount());
    root = undefined;
    router?.history.destroy();
    router?.options.context.queryClient.clear();
    for (const cleanup of cleanups.splice(0).reverse()) {
      cleanup();
    }
    vi.restoreAllMocks();
  }
});
