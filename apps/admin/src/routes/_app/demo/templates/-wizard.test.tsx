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

import { Route } from "./wizard.tsx";

let root: ReturnType<typeof createRoot> | undefined;
let router: ReturnType<typeof getRouter> | undefined;
const cleanups: (() => void)[] = [];
const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000096",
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
  // Each test starts with only Home and the wizard's tab, so closing it returns Home.
  sessionStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Without page tabs, every departure that drops unsaved input asks, as before tab drafts.
const ACCOUNT_WITHOUT_TABS = {
  ...ACCOUNT,
  preferences: preferencesSchema.parse({ layout: { tabs: false } }),
};

// The actual generated route inside the signed-in app layout and its shared page guard.
async function mount(account = ACCOUNT) {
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
    history: createMemoryHistory({ initialEntries: ["/", "/demo/templates/wizard"] }),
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
    expect(document.querySelector("main h1")?.textContent).toBe("New project"),
  );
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

async function typeName(value: string) {
  const input = document.querySelector<HTMLInputElement>('main input[name="name"]');
  if (!input) {
    throw new Error("Expected the project name input");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

async function leaveThroughCancel() {
  await act(async () => control("main button", "Cancel").click());
}

const WIZARD_TAB = '[data-page-tab="/demo/templates/wizard"]';

// The open prompt's copy once Cancel has taken focus, as it does before the modal hides its opener.
async function readPrompt() {
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(
      control('[role="alertdialog"][data-open] button', "Cancel"),
    ),
  );
  const dialog = document.querySelector('[role="alertdialog"][data-open]');
  return {
    title: dialog?.querySelector("h2")?.textContent,
    description: dialog?.querySelector("p")?.textContent,
    actions: [...(dialog?.querySelectorAll("button") ?? [])].map((button) => button.textContent),
  };
}

it("registers the wizard as the Demo menu's third template", () => {
  expect(Route.options.staticData).toMatchObject({
    title: "navigation.wizardTemplate",
    ns: ["demo"],
    nav: { group: "demo", order: 2 },
  });
});

it("closes a clean wizard's tab through Cancel without asking", async () => {
  const instance = await mount();
  await vi.waitFor(() => expect(document.querySelector(WIZARD_TAB)).not.toBeNull());
  await leaveThroughCancel();
  await vi.waitFor(() => expect(instance.state.location.pathname).toBe("/"));
  expect(document.querySelector(WIZARD_TAB)).toBeNull();
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});

it("asks with the named close prompt before Cancel closes a drafted wizard's tab", async () => {
  const instance = await mount();
  const input = await typeName("Eastern purchasing");
  await vi.waitFor(() =>
    expect(document.querySelector(`${WIZARD_TAB} [data-tab-draft]`)).not.toBeNull(),
  );
  await leaveThroughCancel();
  expect(await readPrompt()).toStrictEqual({
    title: "Close “New project”?",
    description: "This tab has unsaved changes. They won't be saved.",
    actions: ["Cancel", "Close and discard"],
  });
  await act(async () => control('[role="alertdialog"][data-open] button', "Cancel").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull(),
  );
  expect(instance.state.location.pathname).toBe("/demo/templates/wizard");
  expect(document.querySelector(`${WIZARD_TAB} [data-tab-draft]`)).not.toBeNull();
  expect(document.querySelector('main input[name="name"]')).toBe(input);
  expect(input.value).toBe("Eastern purchasing");

  await leaveThroughCancel();
  await readPrompt();
  await act(async () =>
    control('[role="alertdialog"][data-open] button', "Close and discard").click(),
  );
  await vi.waitFor(() => expect(instance.state.location.pathname).toBe("/"));
  // The accepted close discards the input, so leaving asks nothing more.
  expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
  expect(document.querySelector(WIZARD_TAB)).toBeNull();
});

it("leaves a clean wizard through Cancel without page tabs, without asking", async () => {
  const instance = await mount(ACCOUNT_WITHOUT_TABS);
  await leaveThroughCancel();
  await vi.waitFor(() => expect(instance.state.location.pathname).toBe("/demo/templates/detail"));
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});

it("confirms before Cancel discards unsaved input without page tabs, and keeps it on Keep editing", async () => {
  const instance = await mount(ACCOUNT_WITHOUT_TABS);
  const input = await typeName("Eastern purchasing");
  await leaveThroughCancel();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"] h2')?.textContent).toBe("Discard changes?"),
  );
  await act(async () => control('[role="alertdialog"] button', "Keep editing").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull(),
  );
  expect(instance.state.location.pathname).toBe("/demo/templates/wizard");
  expect(document.querySelector('main input[name="name"]')).toBe(input);
  expect(input.value).toBe("Eastern purchasing");
  await leaveThroughCancel();
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  await act(async () => control('[role="alertdialog"] button', "Discard").click());
  await vi.waitFor(() => expect(instance.state.location.pathname).toBe("/demo/templates/detail"));
});

it("requires a name, submits through the steps, and releases the guard on success", async () => {
  const instance = await mount();
  await act(async () => control("main button", "Next").click());
  await vi.waitFor(() => expect(document.querySelector("main [role='alert']")).not.toBeNull());
  expect(document.querySelector("main h2")?.textContent).toBe("Basic information");
  await typeName("Eastern purchasing");
  await act(async () => control("main button", "Next").click());
  await vi.waitFor(() =>
    expect(document.querySelector("main .tenon-steps-heading")?.textContent).toBe(
      "Budget and schedule",
    ),
  );
  await act(async () => control("main button", "Next").click());
  await vi.waitFor(() =>
    expect(document.querySelector("main .tenon-steps-heading")?.textContent).toBe("Confirm"),
  );
  expect(document.querySelector("main dl")?.textContent).toContain("Eastern purchasing");
  await act(async () => control("main button", "Submit").click());
  await vi.waitFor(() =>
    expect(control("main h2", "Project created").closest("[data-status]")).not.toBeNull(),
  );
  expect(document.querySelector("main")?.textContent).toContain(
    "“Eastern purchasing” was created in this sample; nothing was sent.",
  );
  await act(async () => control("main a", "View project").click());
  await vi.waitFor(() => expect(instance.state.location.pathname).toBe("/demo/templates/detail"));
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});

it("starts a fresh wizard from Create another, which protects new input again", async () => {
  await mount(ACCOUNT_WITHOUT_TABS);
  await typeName("Eastern purchasing");
  await act(async () => control("main button", "Next").click());
  await vi.waitFor(() =>
    expect(document.querySelector("main .tenon-steps-heading")?.textContent).toBe(
      "Budget and schedule",
    ),
  );
  await act(async () => control("main button", "Next").click());
  await vi.waitFor(() =>
    expect(document.querySelector("main .tenon-steps-heading")?.textContent).toBe("Confirm"),
  );
  await act(async () => control("main button", "Submit").click());
  await vi.waitFor(() => expect(control("main button", "Create another")).not.toBeNull());
  await act(async () => control("main button", "Create another").click());
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('main input[name="name"]')?.value).toBe(""),
  );
  await typeName("Second project");
  await leaveThroughCancel();
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
});
