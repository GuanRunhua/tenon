// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { ColumnSettings } from "./column-settings.tsx";
import type { TENON_TABLE_FEATURES } from "./constants/tenon-table.constants.ts";
import { useTableSettings } from "./hooks/use-table-settings.ts";

const HELPER = createColumnHelper<
  typeof TENON_TABLE_FEATURES,
  { id: string; name: string; email: string; status: string }
>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name", enableHiding: false, meta: { defaultPin: "start" } }),
  HELPER.accessor("email", { header: "Email" }),
  HELPER.accessor("status", {
    header: "Status",
    enablePinning: false,
    meta: { defaultHidden: true },
  }),
  HELPER.display({
    id: "actions",
    header: () => "Rendered actions",
    enableHiding: false,
    meta: { label: "Actions", defaultPin: "end" },
  }),
]);
let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Mount the private panel with its real owner and translated Base UI primitives.
async function mount(isCapped = false) {
  let current: ReturnType<typeof useTableSettings> | undefined;
  function View() {
    const settings = useTableSettings(COLUMNS);
    useEffect(() => {
      current = settings;
    }, [settings]);
    return <ColumnSettings columns={COLUMNS} settings={settings} isCapped={isCapped} />;
  }
  const router = createRouter({
    routeTree: createRootRoute({ component: View }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <RouterProvider router={router} />
      </I18nextProvider>,
    ),
  );
  await act(async () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Columns"]')?.click(),
  );
  return () => {
    if (!current) {
      throw new Error("Expected mounted settings");
    }
    return current;
  };
}
// Observe primitive menu/focus completion through the real event loop.
async function waitFor(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    assertion();
  });
}
// Keyboard entry and activation exercise the same menu actions as pointer/touch.
async function select(column: string, text: string) {
  const trigger = document.querySelector<HTMLElement>(
    `[data-column-id="${column}"] button[aria-haspopup="menu"]`,
  );
  expect(trigger).not.toBeNull();
  await act(async () =>
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })),
  );
  await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (element) => element.textContent === text,
  );
  if (!item) {
    throw new Error(`Expected ${text}`);
  }
  await act(async () => {
    item.focus();
    item.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
}

it("lists all sections in table order, named non-string headers and disabled unhideable checks", async () => {
  await mount();
  expect(
    [...document.querySelectorAll("[data-column-section]")].map((section) =>
      [...section.querySelectorAll("[data-column-id]")].map((row) =>
        row.getAttribute("data-column-id"),
      ),
    ),
  ).toStrictEqual([["name"], ["email", "status"], ["actions"]]);
  expect(
    document
      .querySelector('[data-column-id="name"] [role="checkbox"]')
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
  expect(document.body.textContent).toContain("Always visible");
  expect(document.body.textContent).toContain("Actions");
  expect(document.body.textContent).not.toContain("Rendered actions");
});
it("names each checkbox once from its column text and describes unhideable columns separately", async () => {
  await mount();
  for (const [id, name] of [
    ["name", "Name"],
    ["email", "Email"],
    ["actions", "Actions"],
  ]) {
    const checkbox = document.querySelector(`[data-column-id="${id}"] [role="checkbox"]`);
    if (!checkbox) {
      throw new Error(`Expected ${id} checkbox`);
    }
    const labelId = checkbox?.getAttribute("aria-labelledby");
    const label = labelId ? document.getElementById(labelId) : null;
    expect(label?.textContent).toBe(name);
    expect(label?.contains(checkbox)).toBe(false);
    const descriptionId = checkbox?.getAttribute("aria-describedby");
    expect(descriptionId ? document.getElementById(descriptionId)?.textContent : null).toBe(
      id === "email" ? null : "Always visible",
    );
  }
});
it("toggles visibility, shows all and resets module defaults", async () => {
  const result = await mount();
  await act(async () =>
    document.querySelector<HTMLElement>('[data-column-id="email"] [role="checkbox"]')?.click(),
  );
  expect(result().value.hidden).toStrictEqual(["email", "status"]);
  const button = (text: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (item) => item.textContent === text,
    );
  await act(async () => button("Show all")?.click());
  expect(result().value.hidden).toStrictEqual([]);
  expect(button("Show all")?.disabled).toBe(true);
  await act(async () => button("Reset to default")?.click());
  expect(result().value.hidden).toStrictEqual(["status"]);
});
it("pins, unpins and moves within a section using keyboard menus and announces changes", async () => {
  const result = await mount();
  await select("email", "Move down");
  expect(result().value.order).toStrictEqual(["name", "status", "email", "actions"]);
  expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe("Email moved down");
  await select("email", "Move up");
  await select("email", "Pin left");
  expect(result().value.pinning.start).toStrictEqual(["name", "email"]);
  expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe("Email pinned left");
  await select("email", "Pin right");
  expect(result().value.pinning.end).toStrictEqual(["email", "actions"]);
  await select("email", "Unpin");
  expect(result().value.order).toStrictEqual(["name", "email", "status", "actions"]);
});
it("keeps saved pin sections on mobile, explains the rule and hides menu pin choices", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  await mount(true);
  expect(document.body.textContent).toContain("Pinning applies from 768px.");
  expect(document.body.textContent).toContain(
    "Some pinned columns are temporarily unpinned to leave room for scrolling.",
  );
  const trigger = document.querySelector<HTMLElement>(
    '[data-column-id="email"] button[aria-haspopup="menu"]',
  );
  await act(async () =>
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })),
  );
  await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  expect(
    [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent),
  ).toStrictEqual(["Move up", "Move down"]);
});

it("uses menu-only reordering and keeps non-pinnable options disabled", async () => {
  const result = await mount();
  expect(document.querySelector('[draggable="true"]')).toBeNull();
  await select("email", "Pin right");
  expect(result().value.pinning.end).toStrictEqual(["email", "actions"]);
  const trigger = document.querySelector<HTMLElement>(
    '[data-column-id="status"] button[aria-haspopup="menu"]',
  );
  await act(async () =>
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })),
  );
  await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  const pin = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent === "Pin left",
  );
  expect(pin?.getAttribute("aria-disabled")).toBe("true");
});

it("moves within pinned sections and keeps section-edge moves disabled", async () => {
  const result = await mount();
  await select("email", "Pin left");
  await select("email", "Move up");
  expect(result().value.pinning.start).toStrictEqual(["email", "name"]);
  expect(result().value.order).toStrictEqual(["name", "email", "status", "actions"]);
  const trigger = document.querySelector<HTMLElement>(
    '[data-column-id="email"] button[aria-haspopup="menu"]',
  );
  await act(async () =>
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })),
  );
  await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  const up = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent === "Move up",
  );
  expect(up?.getAttribute("aria-disabled")).toBe("true");
  await act(async () =>
    up?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
  await select("email", "Move down");
  expect(result().value.pinning.start).toStrictEqual(["name", "email"]);
});
