import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { CHOICES, cleanupTools, DEFINITION, renderTools } from "#test/table-tools.tsx";
import type { Page } from "#test/table-tools.tsx";
import { TenonCommunicationException } from "@tenon/exceptions";

import type { TenonTableProps } from "./tenon-table.tsx";

const settingsButton = page.getByRole("button", { name: "Settings", exact: true });

beforeEach(async () => {
  // The old matchMedia stub matched every query, the desktop breakpoint among them.
  await page.viewport(1280, 800);
});
afterEach(async () => {
  cleanupTools();
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
});

// The aria-labels of a tool group's buttons, in order.
function toolNames(name: string) {
  return page
    .getByRole("group", { name, exact: true })
    .getByRole("button")
    .elements()
    .map((node) => node.getAttribute("aria-label"));
}

it.each([false, true])(
  "refreshes once, preserves rows/state after failure and exposes pending in memory=%s",
  async (memory) => {
    // The pending spinner turns only where motion is allowed.
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
    const fixture = await renderTools({ memory });
    const before = fixture.result().table.search;
    const href = fixture.router.state.location.href;
    const pending = Promise.withResolvers<Page>();
    fixture.request.mockReturnValueOnce(pending.promise);
    const refresh = page.getByRole("button", { name: "Refresh", exact: true });
    await userEvent.click(refresh);
    await expect.poll(() => fixture.request.mock.calls.length).toBe(2);
    await expect.element(refresh).toBeDisabled();
    const spinner = refresh.element().querySelector("svg");
    expect(spinner && getComputedStyle(spinner).animationName).toBe("spin");
    // A press on the busy button starts no second read.
    await userEvent.click(refresh, { force: true });
    expect(fixture.request).toHaveBeenCalledTimes(2);
    pending.reject(new TenonCommunicationException("network"));
    await expect.poll(() => fixture.result().query.isError).toBe(true);
    await expect.element(refresh).toBeEnabled();
    await expect.element(page.getByText("Tool record", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(fixture.i18n.t("errors.backgroundRefresh"));
    // The toast viewport's items carry this slot; a background refresh failure raises none.
    expect(document.querySelector('[data-slot="toast"]')).toBeNull();
    expect(fixture.result().table.search).toStrictEqual(before);
    expect(fixture.router.state.location.href).toBe(href);
  },
);

it("uses own enum entries and explicit/raw fallbacks for legal prototype-named choices", async () => {
  expect(CHOICES).toHaveLength(4);
  expect(
    DEFINITION.offsetInput.parse({
      state: "__proto__",
      filter: {
        combinator: "and",
        rules: [{ field: "phase", operator: "=", value: "constructor" }],
      },
    }),
  ).toMatchObject({
    filter: { combinator: "and", rules: [{ field: "phase", operator: "=", value: "constructor" }] },
  });
  const fixture = await renderTools();
  await expect.element(page.getByRole("cell", { name: "toString", exact: true })).toBeVisible();
  await expect.element(page.getByRole("cell", { name: "constructor", exact: true })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: /^Filter State/ }));
  const items = page.getByRole("menuitemcheckbox").or(page.getByRole("menuitem"));
  await expect.element(items.first()).toBeVisible();
  expect(items.elements().map((node) => node.textContent)).toStrictEqual([
    "State: All",
    "Done",
    "Explicit string",
    "__proto__",
    "Explicit constructor",
  ]);
  await userEvent.click(
    page.getByRole("menuitemcheckbox", { name: "Explicit string", exact: true }),
  );
  await expect.poll(() => fixture.result().table.search.state).toBe("toString");
  await expect
    .element(page.getByRole("button", { name: "Filter State: Explicit string", exact: true }))
    .toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => page.getByRole("menu").elements()).toHaveLength(0);
  await userEvent.click(page.getByRole("button", { name: /^Filters/ }));
  await userEvent.click(page.getByRole("tab", { name: "Condition builder", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Add rule", exact: true }));
  // The applied quick filter is already a State rule; the added rule's Value comes last.
  await userEvent.click(page.getByRole("combobox", { name: "Value", exact: true }).last());
  const options = page.getByRole("listbox").getByRole("option");
  await expect.element(options.first()).toBeVisible();
  expect(options.elements().map((node) => node.textContent)).toStrictEqual([
    "Done",
    "Explicit string",
    "__proto__",
    "Explicit constructor",
  ]);
});

it("shows default tools after extra content with translated names and honors every visibility flag", async () => {
  const fixture = await renderTools({
    toolbar: { extra: <button type="button">Extra action</button> },
  });
  expect(toolNames("Table view tools")).toStrictEqual(["Refresh", "Settings"]);
  const extra = page.getByRole("button", { name: "Extra action", exact: true }).element();
  const group = page.getByRole("group", { name: "Table view tools", exact: true }).element();
  expect(extra.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await fixture.i18n.changeLanguage("zh-CN");
  await expect.poll(() => toolNames("表格视图工具")).toStrictEqual(["刷新", "设置"]);
  const variants = [
    { toolbar: { tools: { refresh: false } }, expected: ["Settings"] },
    { toolbar: { tools: { settings: false } }, expected: ["Refresh"] },
    {
      toolbar: { tools: { fullscreen: true } },
      expected: ["Refresh", "Settings", "Full screen"],
    },
    {
      toolbar: { tools: { refresh: false, settings: false, fullscreen: false } },
      expected: [],
    },
    { toolbar: false, expected: [] },
  ] satisfies { toolbar: TenonTableProps<typeof DEFINITION>["toolbar"]; expected: string[] }[];
  expect(variants).toHaveLength(5);
  let screen = fixture.screen;
  for (const variant of variants) {
    await screen.unmount();
    cleanupTools();
    const next = await renderTools({ toolbar: variant.toolbar });
    screen = next.screen;
    expect(toolNames("Table view tools")).toStrictEqual(variant.expected);
  }
});

it("saves density through Settings and resets every draft preference without query or URL changes", async () => {
  const fixture = await renderTools({ memory: true });
  const href = fixture.router.state.location.href;
  const state = fixture.result().table.search;
  const table = page.getByRole("table").element();
  expect(table.getAttribute("data-density")).toBe("standard");
  const dialog = page.getByRole("dialog");
  const levels = [
    { label: "Compact", value: "compact" },
    { label: "Comfortable", value: "comfortable" },
    { label: "Standard", value: "standard" },
  ];
  expect(levels).toHaveLength(3);
  for (const level of levels) {
    await userEvent.click(settingsButton);
    await userEvent.click(dialog.getByRole("button", { name: level.label, exact: true }));
    await userEvent.click(dialog.getByRole("button", { name: "Save", exact: true }));
    await expect.poll(() => dialog.elements()).toHaveLength(0);
    expect(table.getAttribute("data-density")).toBe(level.value);
  }
  await userEvent.click(settingsButton);
  await userEvent.click(dialog.getByRole("button", { name: "Comfortable", exact: true }));
  expect(table.getAttribute("data-density")).toBe("standard");
  await userEvent.click(dialog.getByRole("button", { name: "Reset to default", exact: true }));
  await expect.element(dialog.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  expect(table.getAttribute("data-density")).toBe("standard");
  expect(fixture.request).toHaveBeenCalledOnce();
  expect(fixture.result().table.search).toStrictEqual(state);
  expect(fixture.router.state.location.href).toBe(href);
  expect(localStorage.length).toBe(0);
});
