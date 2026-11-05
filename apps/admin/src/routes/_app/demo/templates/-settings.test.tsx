// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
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
  id: "019a17e4-3c4b-7000-8000-000000000098",
  name: "Template reviewer",
  email: "templates@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};

// Without page tabs, every departure that drops unsaved input asks, as before tab drafts.
const ACCOUNT_WITHOUT_TABS = {
  ...ACCOUNT,
  preferences: preferencesSchema.parse({ layout: { tabs: false } }),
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

// The actual generated route inside the signed-in app layout.
async function mount(href: string, account = ACCOUNT) {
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
  setCachedAccount(instance.options.context.queryClient, account);
  await instance.load();
  root = createRoot(document);
  await act(async () => root?.render(<RouterProvider router={instance} />));
  await vi.waitFor(() =>
    expect(document.querySelector("h1")?.textContent).toBe("Workspace settings"),
  );
  return instance;
}

function sectionLink(label: string) {
  const link = [
    ...document.querySelectorAll<HTMLAnchorElement>('main nav[aria-label="Settings sections"] a'),
  ].find((element) => element.textContent?.startsWith(label));
  if (!link) {
    throw new Error(`Expected the ${label} section link`);
  }
  return link;
}

async function typeName(value: string) {
  const input = document.querySelector<HTMLInputElement>('main input[name="name"]');
  if (!input) {
    throw new Error("Expected the workspace name input");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

it("moves between the sections through ?section=, keeping each section's own controls", async () => {
  const instance = await mount("/demo/templates/settings");
  await act(async () => sectionLink("Notifications").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "notifications"),
  );
  const toggle = document.querySelector<HTMLElement>('main [role="switch"]');
  expect(toggle?.getAttribute("aria-checked")).toBe("true");
  await act(async () => toggle?.click());
  expect(toggle?.getAttribute("aria-checked")).toBe("false");
  await act(async () => sectionLink("Activity").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "activity"),
  );
  await act(async () => sectionLink("Security").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "security"),
  );
  expect(document.querySelector("main dl")?.textContent).toContain("Sign-in methods");
});

// The demo's own warning scope, not the kit's: General's own link keeps it mounted, so it never asks.
it("keeps a dirty General section on its own link without asking, and asks before another section without page tabs", async () => {
  const instance = await mount("/demo/templates/settings", ACCOUNT_WITHOUT_TABS);
  const input = await typeName("Eastern branch");
  await act(async () => sectionLink("General").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "general"),
  );
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(document.querySelector('main input[name="name"]')).toBe(input);
  expect(input.value).toBe("Eastern branch");
  await act(async () => sectionLink("Notifications").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"] h2')?.textContent).toBe("Discard changes?"),
  );
  expect(instance.state.location.search).toHaveProperty("section", "general");
});

it("keeps the General draft with its page tab when another section opens, and restores it", async () => {
  const instance = await mount("/demo/templates/settings");
  await typeName("Eastern branch");
  await act(async () => sectionLink("Notifications").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "notifications"),
  );
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(document.querySelector('main input[name="name"]')).toBeNull();
  expect(
    document.querySelector('[data-page-tab="/demo/templates/settings"] [data-tab-draft]'),
  ).not.toBeNull();
  await act(async () => sectionLink("General").click());
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('main input[name="name"]')?.value).toBe(
      "Eastern branch",
    ),
  );
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});
