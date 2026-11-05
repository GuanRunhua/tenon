// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { buildNavigation } from "#/lib/utils/navigation.util.ts";
import enCommon from "#/locales/en/common.json";
import enDemo from "#/locales/en/demo.json";
import zhCommon from "#/locales/zh-cn/common.json";
import zhDemo from "#/locales/zh-cn/demo.json";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { Route } from "./settings.tsx";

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

// Without page tabs, every departure that drops unsaved input asks, as before tab drafts.
const ACCOUNT_WITHOUT_TABS = {
  ...ACCOUNT,
  preferences: preferencesSchema.parse({ layout: { tabs: false } }),
};

// The actual generated route inside the signed-in app layout, at a card width the test chooses.
async function mount(href: string, width = 1200, account = ACCOUNT) {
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
    new DOMRect(0, 0, width, 800),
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
    throw new Error("Expected the workspace name input");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

// Copy keys in the same order and nesting in both languages.
function shapeOf(value: unknown): unknown {
  if (typeof value !== "object" || value === null) {
    return typeof value;
  }
  return Object.entries(value).map(([key, entry]) => [key, shapeOf(entry)]);
}

it("lists the three templates under one Page templates item in the Demo menu", () => {
  expect(Route.options.staticData).toMatchObject({
    title: "navigation.settingsTemplate",
    ns: ["demo"],
    nav: { group: "demo", order: 0 },
  });
  const instance = getRouter();
  try {
    const demo = buildNavigation(Object.values(instance.routesById)).find(
      (section) => section.id === "demo",
    );
    const templates = demo?.items.at(-1);
    expect(templates?.title).toBe("navigation.templatesDemo");
    expect(templates?.children.map((item) => item.to)).toStrictEqual([
      "/demo/templates/settings",
      "/demo/templates/detail",
      "/demo/templates/wizard",
    ]);
  } finally {
    instance.history.destroy();
    instance.options.context.queryClient.clear();
  }
});

it("supplies the same template copy and menu names in English and Simplified Chinese", () => {
  const keys = ["templatesDemo", "settingsTemplate", "detailTemplate", "wizardTemplate"] as const;
  expect(keys.map((key) => enCommon.navigation[key])).toStrictEqual([
    "Page templates",
    "Settings page",
    "Detail page",
    "Step wizard",
  ]);
  expect(keys.map((key) => zhCommon.navigation[key])).toStrictEqual([
    "页面模板",
    "设置页",
    "详情页",
    "分步向导",
  ]);
  expect(shapeOf(zhDemo.templatesDemo)).toStrictEqual(shapeOf(enDemo.templatesDemo));
});

it("renders the settings sections in one card and moves between them through ?section=", async () => {
  const instance = await mount("/demo/templates/settings");
  expect(document.title).toBe("Workspace settings · Tenon Admin");
  const links = [
    ...document.querySelectorAll<HTMLAnchorElement>('main nav[aria-label="Settings sections"] a'),
  ];
  expect(links.map((link) => link.textContent)).toStrictEqual([
    "General",
    "Notifications",
    "Security",
    "Activity",
  ]);
  expect(sectionLink("General").getAttribute("aria-current")).toBe("page");
  expect(document.querySelector('main input[name="name"]')).not.toBeNull();
  expect(sectionLink("Activity").getAttribute("href")).toBe(
    "/demo/templates/settings?section=activity",
  );
  await act(async () => sectionLink("Activity").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "activity"),
  );
  // Activity fills the page, so only its own named list scrolls.
  expect(document.querySelector("main [data-page-fill]")).not.toBeNull();
  const list = document.querySelector<HTMLElement>('main [role="region"][tabindex="0"]');
  expect(list?.className).toContain("overflow-y-auto");
  expect(list?.querySelectorAll("li")).toHaveLength(8);
  await act(async () => sectionLink("Security").click());
  await vi.waitFor(() => expect(document.querySelector("main [data-page-fill]")).toBeNull());
  expect(document.querySelector("main dl")?.textContent).toContain("Sign-in methods");
});

it("opens a section from the compact list and returns to the list through Back", async () => {
  const instance = await mount("/demo/templates/settings", 390);
  const nav = document.querySelector('main nav[aria-label="Settings sections"]');
  expect(nav?.hasAttribute("hidden")).toBe(false);
  expect(sectionLink("Notifications").textContent).toBe("NotificationsEmail and in-app messages");
  await act(async () => sectionLink("Notifications").click());
  await vi.waitFor(() => expect(nav?.hasAttribute("hidden")).toBe(true));
  const toggle = document.querySelector<HTMLElement>('main [role="switch"]');
  expect(toggle?.getAttribute("aria-checked")).toBe("true");
  await act(async () => toggle?.click());
  expect(toggle?.getAttribute("aria-checked")).toBe("false");
  const back = [...document.querySelectorAll<HTMLAnchorElement>("main a")].find(
    (link) => link.textContent === "Workspace settings",
  );
  expect(back?.getAttribute("href")).toBe("/demo/templates/settings");
  await act(async () => back?.click());
  await vi.waitFor(() => expect(instance.state.location.search).not.toHaveProperty("section"));
  expect(nav?.hasAttribute("hidden")).toBe(false);
});

it("confirms before another section discards the General draft without page tabs, and keeps it on Keep editing", async () => {
  const instance = await mount("/demo/templates/settings", 1200, ACCOUNT_WITHOUT_TABS);
  const input = await typeName("Eastern branch");
  // General is already the shown section, so its own link keeps the draft without asking.
  await act(async () => sectionLink("General").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "general"),
  );
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(input.value).toBe("Eastern branch");
  await act(async () => sectionLink("Notifications").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"] h2')?.textContent).toBe("Discard changes?"),
  );
  await act(async () => control('[role="alertdialog"] button', "Keep editing").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull(),
  );
  expect(instance.state.location.search).toHaveProperty("section", "general");
  expect(document.querySelector('main input[name="name"]')).toBe(input);
  expect(input.value).toBe("Eastern branch");
  await act(async () => sectionLink("Notifications").click());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  await act(async () => control('[role="alertdialog"] button', "Discard").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "notifications"),
  );
  await act(async () => sectionLink("General").click());
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('main input[name="name"]')?.value).toBe(
      "Northwind Office Supplies",
    ),
  );
  expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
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
