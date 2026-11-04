// @vitest-environment jsdom
import { createBrowserHistory, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

let root: ReturnType<typeof createRoot> | undefined;
let router: ReturnType<typeof getRouter> | undefined;
const cleanups: (() => void)[] = [];
const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000094",
  name: "Overlay reviewer",
  email: "overlay@example.test",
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
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The overlay stage inside the signed-in app layout, entered from Home in browser history, whose
// Back the page guard blocks.
async function mount() {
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
  const head = routeTree.options.head;
  routeTree.update({ head: () => ({ links: [{ rel: "stylesheet", href: "/src/styles.css" }] }) });
  cleanups.push(() => routeTree.update({ head }));
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  const history = createBrowserHistory();
  history.replace("/");
  history.flush();
  history.push("/demo/forms#overlay");
  history.flush();
  cleanups.push(() => history.destroy());
  instance.update({
    history,
    context: instance.options.context,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, ACCOUNT);
  await instance.load();
  root = createRoot(document);
  await act(async () => root?.render(<RouterProvider router={instance} />));
  await vi.waitFor(() => expect(section("Edit record")).not.toBeNull());
  return instance;
}

// The Demo card with this title.
function section(title: string) {
  const heading = [...document.querySelectorAll("main section > h2")].find(
    (item) => item.textContent === title,
  );
  const element = heading?.closest("section");
  if (!element) {
    throw new Error(`Missing section ${title}`);
  }
  return element;
}
function button(label: string, scope: ParentNode = document) {
  const target = [...scope.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!target) {
    throw new Error(`Missing button ${label}`);
  }
  return target;
}
// The open overlay form; the layout keeps other dialogs, such as its settings, mounted closed.
function popup() {
  return document.querySelector<HTMLElement>("[role=dialog][data-open]");
}
function prompt() {
  return document.querySelector<HTMLElement>("[role=alertdialog][data-open]");
}
function field(name: string) {
  const element = popup()?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) {
    throw new Error(`Missing field ${name}`);
  }
  return element;
}
async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    element.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
// Browser Back while the overlay is open, answered through the page's shared prompt.
async function goBack(instance: ReturnType<typeof getRouter>, answer: "Keep editing" | "Discard") {
  await act(async () => instance.history.back());
  await vi.waitFor(() => expect(prompt()?.textContent).toContain("Discard changes?"));
  const shared = prompt();
  if (!shared) {
    throw new Error("Expected the shared discard prompt");
  }
  await act(async () => button(answer, shared).click());
}

const OVERLAYS = [
  {
    kind: "Dialog",
    open: () => button("Edit", section("Edit record")),
    title: "Edit member",
  },
  {
    kind: "Drawer",
    open: () => {
      const item = [...section("Page form with items").querySelectorAll("tbody tr")].find(
        (row) => row.querySelector("td span")?.textContent === "A4 paper, 5 reams",
      );
      if (!item) {
        throw new Error("Missing the A4 paper row");
      }
      return button("Edit", item);
    },
    title: "Edit item",
  },
] as const;

it("asks before history navigation drops a dirty Dialog or Drawer, keeping or discarding it", async () => {
  expect(OVERLAYS).toHaveLength(2);
  for (const overlay of OVERLAYS) {
    const instance = await mount();
    await act(async () => overlay.open().click());
    await vi.waitFor(() => expect(popup()?.querySelector("h2")?.textContent).toBe(overlay.title));
    await type(field("name"), `Unsaved ${overlay.kind}`);
    await goBack(instance, "Keep editing");
    await vi.waitFor(() => expect(prompt()).toBeNull());
    expect(instance.state.location.pathname).toBe("/demo/forms");
    expect(field("name").value).toBe(`Unsaved ${overlay.kind}`);
    await goBack(instance, "Discard");
    await vi.waitFor(() => expect(instance.state.location.pathname).toBe("/"));
    await vi.waitFor(() => expect(popup()).toBeNull());
    await act(async () => root?.unmount());
    root = undefined;
    router?.history.destroy();
    router?.options.context.queryClient.clear();
    for (const cleanup of cleanups.splice(0).reverse()) {
      cleanup();
    }
    vi.restoreAllMocks();
    document.body.replaceChildren();
  }
});

it("leaves a clean open Dialog through history navigation without asking", async () => {
  const instance = await mount();
  await act(async () => button("Edit", section("Edit record")).click());
  await vi.waitFor(() => expect(popup()).not.toBeNull());
  await act(async () => instance.history.back());
  await vi.waitFor(() => expect(instance.state.location.pathname).toBe("/"));
  expect(prompt()).toBeNull();
  await vi.waitFor(() => expect(popup()).toBeNull());
});
