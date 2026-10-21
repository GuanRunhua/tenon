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
  id: "019a17e4-3c4b-7000-8000-000000000099",
  name: "Demo reviewer",
  email: "demo@example.test",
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

// The actual generated route, app providers, Query controllers and editable component are mounted.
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
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    window.setTimeout(() => {
      act(() => callback(performance.now()));
    }, 0),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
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
    history: createMemoryHistory({ initialEntries: ["/", "/demo/table"] }),
    context: instance.options.context,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, ACCOUNT);
  await instance.load();
  root = createRoot(document);
  await act(async () => root?.render(<RouterProvider router={instance} />));
  await settle(() => expect(document.querySelector("h1")?.textContent).toBe("Editable table"));
  await settle(() =>
    expect(document.querySelector('[data-editable-row-id="operations-01"]')).not.toBeNull(),
  );
}

// Flush native Query and control work inside act before each existing bounded assertion poll.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}

function control(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent === label,
  );
  if (!button) {
    throw new Error(`Expected ${label}`);
  }
  return button;
}
function tab(label: string) {
  const trigger = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (element) => element.textContent === label,
  );
  if (!trigger) {
    throw new Error(`Expected ${label} view`);
  }
  return trigger;
}

it("keeps the selected Demo view and native row draft on decline, then changes view only on shared acceptance", async () => {
  await mount();
  const edit = document.querySelector<HTMLButtonElement>('[data-editable-row-id="operations-01"]');
  if (!edit) {
    throw new Error("Expected actual Edit entry");
  }
  await act(async () => edit.click());
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"] input')).not.toBeNull(),
  );
  const name = document.querySelector<HTMLInputElement>('[data-slot="editable-table-field"] input');
  if (!name) {
    throw new Error("Expected native row field");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      name,
      "Local Demo draft",
    );
    name.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => tab("External changes").click());
  await settle(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
  );
  await act(async () => control("Keep editing").click());
  expect(tab("Row editing").getAttribute("aria-selected")).toBe("true");
  expect(document.querySelector('[data-slot="editable-table-field"] input')).toBe(name);
  expect(name.value).toBe("Local Demo draft");
  await act(async () => tab("External changes").click());
  await settle(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
  );
  await act(async () => control("Discard").click());
  await settle(() => expect(tab("External changes").getAttribute("aria-selected")).toBe("true"));
  expect(document.body.textContent).toContain("External change controls");
  expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull();
  await act(async () => tab("Multiple forms").click());
  await settle(() => {
    expect(document.body.textContent).toContain("Notification rules");
    expect(document.querySelectorAll("table")).toHaveLength(2);
    expect(document.body.textContent).toContain("Save profile");
  });
});
